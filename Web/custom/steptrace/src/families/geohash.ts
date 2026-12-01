import { el, setRailLabel } from "../render"
import type { MountHandle } from "../types"
import {
  createIndexedBoard,
  createPresence,
  createStepPlayer,
  createStructureShell,
  onEnter,
  type CellPaint,
} from "./interactive-structure"

export interface GeohashConfig {
  lon: number
  lat: number
  precision: number
}

interface Box {
  west: number
  east: number
  south: number
  north: number
}

interface SceneCell {
  key: string
  layer: string
  box: Box
  label: string
  meta?: string
  state: "" | "excluded" | "found" | "break"
}

interface Scene {
  frame: Box
  rotated: boolean
  place: string
  cells: SceneCell[]
  range: Box | null
  parent: Box | null
  bits: number[]
  current: number | null
  chars: string
  detail: string
}

const SVG_NS = "http://www.w3.org/2000/svg"
export const GEOHASH_BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz"
const WORLD: Box = { west: -180, east: 180, south: -90, north: 90 }
const MAP_PAD = 12
const ZOOM_MS = 640
const OUTLINE_MS = 180
const CLIP_MARGIN = 24

// Screen = R(turn) · diag(kx, ky) · (world − center) + screen, with world x the
// longitude and world y the negated latitude.
interface Camera {
  turn: number
  kx: number
  ky: number
  cx: number
  cy: number
  sx: number
  sy: number
}

function cameraMatrix({ turn, kx, ky, cx, cy, sx, sy }: Camera) {
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  const a = kx * cos
  const b = kx * sin
  const c = -ky * sin
  const d = ky * cos
  return { a, b, c, d, e: sx - (a * cx + c * cy), f: sy - (b * cx + d * cy) }
}

type Point = { x: number; y: number }

// Sutherland–Hodgman against an axis-aligned box: an outline far larger than the
// map is cut to just outside it, so its dashes never span thousands of pixels.
function clipPolygon(points: Point[], minX: number, minY: number, maxX: number, maxY: number) {
  const edges: Array<[(p: Point) => boolean, (p: Point, q: Point) => Point]> = [
    [
      (p) => p.x >= minX,
      (p, q) => ({ x: minX, y: p.y + ((q.y - p.y) * (minX - p.x)) / (q.x - p.x) }),
    ],
    [
      (p) => p.x <= maxX,
      (p, q) => ({ x: maxX, y: p.y + ((q.y - p.y) * (maxX - p.x)) / (q.x - p.x) }),
    ],
    [
      (p) => p.y >= minY,
      (p, q) => ({ x: p.x + ((q.x - p.x) * (minY - p.y)) / (q.y - p.y), y: minY }),
    ],
    [
      (p) => p.y <= maxY,
      (p, q) => ({ x: p.x + ((q.x - p.x) * (maxY - p.y)) / (q.y - p.y), y: maxY }),
    ],
  ]
  let shape = points
  for (const [inside, cross] of edges) {
    const next: Point[] = []
    shape.forEach((current, index) => {
      const previous = shape[(index + shape.length - 1) % shape.length]
      if (inside(current)) {
        if (!inside(previous)) next.push(cross(previous, current))
        next.push(current)
      } else if (inside(previous)) next.push(cross(previous, current))
    })
    shape = next
    if (!shape.length) break
  }
  return shape
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

// Scale moves geometrically and the centre moves in step with 1 / scale, so the
// point the zoom closes in on stays put on screen the way a map zoom does.
function blendCamera(from: Camera, to: Camera, t: number): Camera {
  const e = ease(t)
  const kx = from.kx * (to.kx / from.kx) ** e
  const ky = from.ky * (to.ky / from.ky) ** e
  const s0 = Math.sqrt(from.kx * from.ky)
  const s1 = Math.sqrt(to.kx * to.ky)
  const s = Math.sqrt(kx * ky)
  const w = Math.abs(s1 - s0) < 1e-9 ? e : (1 / s0 - 1 / s) / (1 / s0 - 1 / s1)
  return {
    turn: from.turn + (to.turn - from.turn) * e,
    kx,
    ky,
    cx: from.cx + (to.cx - from.cx) * w,
    cy: from.cy + (to.cy - from.cy) * w,
    sx: from.sx + (to.sx - from.sx) * e,
    sy: from.sy + (to.sy - from.sy) * e,
  }
}
const NEIGHBOUR_MARGIN = 0.18

function svgEl(name: string, className: string) {
  const node = document.createElementNS(SVG_NS, name)
  node.setAttribute("class", className)
  return node
}

const isLonBit = (index: number) => index % 2 === 0

function halve(box: Box, lonAxis: boolean, upper: boolean): Box {
  if (lonAxis) {
    const mid = (box.west + box.east) / 2
    return upper ? { ...box, west: mid } : { ...box, east: mid }
  }
  const mid = (box.south + box.north) / 2
  return upper ? { ...box, south: mid } : { ...box, north: mid }
}

export function encodeGeohash(lon: number, lat: number, precision: number) {
  let box = WORLD
  let hash = ""
  for (let char = 0; char < precision; char++) {
    let value = 0
    for (let bit = 0; bit < 5; bit++) {
      const lonAxis = isLonBit(char * 5 + bit)
      const mid = lonAxis ? (box.west + box.east) / 2 : (box.south + box.north) / 2
      const upper = (lonAxis ? lon : lat) >= mid
      value = value * 2 + (upper ? 1 : 0)
      box = halve(box, lonAxis, upper)
    }
    hash += GEOHASH_BASE32[value]
  }
  return hash
}

function cellOf(hash: string): Box {
  let box = WORLD
  ;[...hash].forEach((char, position) => {
    const value = GEOHASH_BASE32.indexOf(char)
    for (let bit = 0; bit < 5; bit++)
      box = halve(box, isLonBit(position * 5 + bit), ((value >> (4 - bit)) & 1) === 1)
  })
  return box
}

const within = (inner: Box, outer: Box) =>
  inner.west >= outer.west &&
  inner.east <= outer.east &&
  inner.south >= outer.south &&
  inner.north <= outer.north

const format = (value: number) => String(Number(value.toFixed(4)))

function subcells(prefix: string): SceneCell[] {
  return [...GEOHASH_BASE32].map((char) => ({
    key: prefix + char,
    layer: prefix,
    box: cellOf(prefix + char),
    label: char,
    state: "",
  }))
}

// One scene per bisection, plus a zoom scene each time a character completes.
// The finished cell's own 32 cells are born inside it on its last bit, so the
// zoom grows them into the next frame, and the level just left stays around
// the frame as unlabelled, unfilled context, with the dashed parent outline
// marking the frame itself.
function encodeScenes(lon: number, lat: number, precision: number): Scene[] {
  const scenes: Scene[] = []
  const bits: number[] = []
  let prefix = ""
  let context: SceneCell[] = []
  for (let char = 0; char < precision; char++) {
    const frame = cellOf(prefix)
    const cells = subcells(prefix)
    const around = context.map((cell) => ({ ...cell, label: "" }))
    const level = {
      frame,
      rotated: prefix.length % 2 === 1,
      parent: frame,
      place: prefix || "world",
    }
    const zoom: Scene = {
      ...level,
      cells: [...around, ...cells],
      range: frame,
      bits: [...bits],
      current: null,
      chars: prefix,
      detail: prefix ? `zoom into cell ${prefix}` : "whole world",
    }
    scenes.push(zoom)
    if (prefix) scenes.push(zoom)
    let range = frame
    let value = 0
    for (let bit = 0; bit < 5; bit++) {
      const index = char * 5 + bit
      const lonAxis = isLonBit(index)
      const mid = lonAxis ? (range.west + range.east) / 2 : (range.south + range.north) / 2
      const coordinate = lonAxis ? lon : lat
      const upper = coordinate >= mid
      range = halve(range, lonAxis, upper)
      value = value * 2 + (upper ? 1 : 0)
      bits.push(upper ? 1 : 0)
      const done = bit === 4
      const shown = range
      const chars = done ? prefix + GEOHASH_BASE32[value] : prefix
      const born =
        done && char + 1 < precision ? subcells(chars).map((cell) => ({ ...cell, label: "" })) : []
      scenes.push({
        ...level,
        cells: [
          ...around,
          ...cells.map((cell) => ({
            ...cell,
            state: within(cell.box, shown)
              ? done
                ? ("found" as const)
                : ("" as const)
              : ("excluded" as const),
          })),
          ...born,
        ],
        range: shown,
        bits: [...bits],
        current: index,
        chars,
        detail: `bit ${index} · ${lonAxis ? "lon" : "lat"} ${format(coordinate)} ${
          upper ? "≥" : "<"
        } ${format(mid)} → ${upper ? 1 : 0}`,
      })
    }
    context = cells
    prefix += GEOHASH_BASE32[value]
  }
  return scenes
}

function sharedPrefix(a: string, b: string) {
  let length = 0
  while (length < a.length && a[length] === b[length]) length++
  return length
}

function neighbourScene(
  lon: number,
  lat: number,
  precision: number,
): Scene & { breaks: number; neighbours: number } {
  const hash = encodeGeohash(lon, lat, precision)
  const center = cellOf(hash)
  const width = center.east - center.west
  const height = center.north - center.south
  const cells: SceneCell[] = []
  let breaks = 0
  for (const dy of [1, 0, -1])
    for (const dx of [-1, 0, 1]) {
      const box = {
        west: center.west + dx * width,
        east: center.east + dx * width,
        south: center.south + dy * height,
        north: center.north + dy * height,
      }
      if (box.south < WORLD.south || box.north > WORLD.north) continue
      const midLon = (box.west + box.east) / 2
      const wrapped = ((((midLon + 180) % 360) + 360) % 360) - 180
      const neighbour = encodeGeohash(wrapped, (box.south + box.north) / 2, precision)
      const shared = sharedPrefix(neighbour, hash)
      const isCenter = dx === 0 && dy === 0
      const broken = !isCenter && shared < precision - 1
      if (broken) breaks++
      cells.push({
        key: neighbour,
        layer: `cover ${hash}`,
        box,
        label: neighbour,
        meta: isCenter ? "point" : `prefix ${shared}`,
        state: isCenter ? "found" : broken ? "break" : "",
      })
    }
  const covered = new Set(cells.map((cell) => cell.key))
  const siblings = subcells(hash.slice(0, -1)).map((cell) => ({ ...cell, label: "" }))
  const margin = Math.max(width, height) * NEIGHBOUR_MARGIN
  const frame = {
    west: Math.min(...cells.map((cell) => cell.box.west)) - margin,
    east: Math.max(...cells.map((cell) => cell.box.east)) + margin,
    south: Math.min(...cells.map((cell) => cell.box.south)) - margin,
    north: Math.max(...cells.map((cell) => cell.box.north)) + margin,
  }
  const bits = [...hash].flatMap((char) => {
    const value = GEOHASH_BASE32.indexOf(char)
    return [4, 3, 2, 1, 0].map((shift) => (value >> shift) & 1)
  })
  return {
    frame,
    rotated: false,
    place: `around ${hash}`,
    cells: [...siblings, ...cells],
    range: null,
    parent: cellOf(hash.slice(0, -1)),
    bits,
    current: null,
    chars: hash,
    detail: `3 × 3 cover around ${hash}`,
    breaks,
    neighbours: covered.size - 1,
  }
}

export function mountGeohash(root: HTMLElement, config: GeohashConfig): MountHandle {
  const shell = createStructureShell(
    root,
    "geohash",
    "geohash",
    "Interactive geohash encoder",
    "spatial-partition",
    "steptrace__geohash",
  )
  const precision = config.precision
  const mapLabel = el("div", "steptrace__rail-label")
  const svg = svgEl("svg", "steptrace__geohash-map") as SVGSVGElement
  svg.setAttribute("role", "img")
  // Cells and outlines sit in map coordinates under one camera, so a zoom moves
  // a single transform instead of every cell. Labels and the point stay in
  // screen space so they keep their size.
  const camera = svgEl("g", "steptrace__geohash-camera")
  const cellLayer = svgEl("g", "steptrace__geohash-cells")
  const outlineLayer = svgEl("g", "steptrace__geohash-outlines")
  camera.append(cellLayer)
  const labelLayer = svgEl("g", "steptrace__geohash-labels")
  const pointView = svgEl("g", "steptrace__geohash-point")
  const pointDot = svgEl("circle", "steptrace__geohash-dot")
  pointView.append(pointDot)
  svg.append(camera, outlineLayer, labelLayer, pointView)
  const bitsLabel = el("div", "steptrace__rail-label")
  const groupsWrap = el("div", "steptrace__geohash-groups")
  shell.stage.append(mapLabel, svg, bitsLabel, groupsWrap)
  // Each character owns a column: its five interleaved bits above the base-32
  // character they name.
  const groups = Array.from({ length: precision }, (_, char) => {
    const column = el("div", "steptrace__geohash-group")
    groupsWrap.append(column)
    const bits = createIndexedBoard(column, 5, `Bits ${char * 5} to ${char * 5 + 4}`, {
      glide: false,
    })
    const letter = createIndexedBoard(column, 1, `Character ${char + 1}`, { glide: false })
    bits.element.classList.add("steptrace__geohash-bits")
    letter.element.classList.add("steptrace__geohash-char-cell")
    return { bits, char: letter, shown: "" }
  })
  shell.legend(
    [
      { label: "Point", mark: "geohash-point", shape: "dot" },
      { label: "Remaining Range", mark: "geohash-range", shape: "box" },
      { label: "Parent Cell", mark: "geohash-parent", shape: "box" },
      { label: "Excluded Half", mark: "geohash-excluded", shape: "box" },
      { label: "Encoded Cell", mark: "geohash-found", shape: "box" },
      { label: "Shorter Shared Prefix", mark: "geohash-break", shape: "box" },
    ],
    "Geohash state legend",
  )

  const lonInput = shell.input("Longitude", "Lon", 9)
  const latInput = shell.input("Latitude", "Lat", 9)
  for (const input of [lonInput, latInput]) {
    input.type = "number"
    input.step = "any"
  }
  const encode = shell.button("Encode", true)
  const neighbours = shell.button("Neighbours")
  const reset = shell.button("Reset")
  shell.controls.append(lonInput, latInput, encode, neighbours, reset)

  const presence = createPresence(shell.reducedMotion)
  const player = createStepPlayer(shell.reducedMotion)
  const levelViews = new Map<string, { group: SVGElement; items: Map<string, SVGElement> }>()
  const cellSizes = new WeakMap<Element, { width: number; height: number }>()
  const labelViews = new Map<string, { group: SVGElement; items: Map<string, SVGElement> }>()
  interface Outline {
    group: SVGElement
    path: SVGPathElement
    from: Box
    to: Box
    start: number
  }
  const outlines = new Map<string, Outline>()
  const fading = new Set<Outline>()
  let point = { lon: config.lon, lat: config.lat }
  let scene: Scene = encodeScenes(point.lon, point.lat, precision)[0]
  let shown: Camera | null = null
  let target: Camera | null = null
  let zoom: { from: Camera; to: Camera; start: number } | null = null
  let frame = 0
  // A label shows once its cell is large enough on screen to hold it, so labels
  // appear and fade with the zoom instead of crowding a cell still far away.
  const anchors = new Map<
    SVGTextElement,
    { lon: number; lat: number; lift: number; width: number; height: number; fits: number }
  >()
  let size = { width: 0, height: 0 }

  // A step rewrites only what changed, so Obsidian's editor observers and style
  // recalculation do not stall the first frames of every transition.
  const written = new WeakMap<object, Record<string, string>>()
  const write = (target: object, name: string, value: string, apply: () => void) => {
    const record = written.get(target) ?? {}
    if (record[name] === value) return
    record[name] = value
    written.set(target, record)
    apply()
  }
  const setText = (element: Element, text: string) =>
    write(element, "text", text, () => {
      element.textContent = text
    })
  const setData = (element: SVGElement, name: string, value: string) =>
    write(element, name, value, () => {
      element.dataset[name] = value
    })

  function keyed<V extends { group: SVGElement }>(
    views: Map<string, V>,
    keys: readonly string[],
    layer: SVGElement,
    build: (key: string) => V,
  ) {
    const kept = new Set(keys)
    for (const [key, view] of views) {
      if (kept.has(key)) continue
      views.delete(key)
      presence.exit(view.group)
    }
    return keys.map((key) => {
      let view = views.get(key)
      if (!view) {
        view = build(key)
        layer.append(view.group)
        views.set(key, view)
        presence.enter(view.group)
      }
      return view
    })
  }

  const outlineBox = (outline: Outline, now: number): Box => {
    const t = Math.min(1, Math.max(0, (now - outline.start) / OUTLINE_MS))
    const e = 1 - (1 - t) ** 3
    const mix = (from: number, to: number) => from + (to - from) * e
    const { from, to } = outline
    return {
      west: mix(from.west, to.west),
      east: mix(from.east, to.east),
      south: mix(from.south, to.south),
      north: mix(from.north, to.north),
    }
  }

  function applyCamera(view: Camera, now: number) {
    const { a, b, c, d, e, f } = cameraMatrix(view)
    camera.style.transform = `matrix(${a}, ${b}, ${c}, ${d}, ${e}, ${f})`
    const at = (lon: number, lat: number) => ({
      x: a * lon - c * lat + e,
      y: b * lon - d * lat + f,
    })
    for (const [text, anchor] of anchors) {
      if (!text.isConnected) {
        anchors.delete(text)
        continue
      }
      const spot = at(anchor.lon, anchor.lat)
      const [label, meta] = text.children as unknown as [SVGTSpanElement, SVGTSpanElement]
      label.setAttribute("x", String(spot.x))
      label.setAttribute("y", String(spot.y - anchor.lift))
      meta.setAttribute("x", String(spot.x))
      meta.setAttribute("y", String(spot.y + anchor.lift + 2))
      const room = Math.min(view.kx * anchor.width, view.ky * anchor.height)
      text.style.opacity = String(
        Math.min(1, Math.max(0, (room - anchor.fits * 0.7) / (anchor.fits * 0.3))),
      )
    }
    // A level whose cells are sub-pixel or many screens wide shows no grid at
    // this zoom, and skipping it keeps non-scaling strokes cheap mid-zoom.
    const limit = 8 * Math.max(size.width, size.height, 1)
    for (const level of cellLayer.children) {
      const cell = cellSizes.get(level)
      if (!cell) continue
      const room = Math.min(view.kx * cell.width, view.ky * cell.height)
      const hidden = room < 2 || room > limit ? "none" : ""
      if ((level as SVGElement).style.display !== hidden)
        (level as SVGElement).style.display = hidden
    }
    for (const outline of [...outlines.values(), ...fading]) {
      if (!outline.group.isConnected) {
        fading.delete(outline)
        continue
      }
      const box = outlineBox(outline, now)
      const shape = clipPolygon(
        [
          at(box.west, box.north),
          at(box.east, box.north),
          at(box.east, box.south),
          at(box.west, box.south),
        ],
        -CLIP_MARGIN,
        -CLIP_MARGIN,
        size.width + CLIP_MARGIN,
        size.height + CLIP_MARGIN,
      )
      outline.path.setAttribute(
        "d",
        shape.length > 2 ? `M ${shape.map(({ x, y }) => `${x} ${y}`).join(" L ")} Z` : "",
      )
    }
    const dot = at(point.lon, point.lat)
    pointView.style.transform = `translate(${dot.x}px, ${dot.y}px)`
  }

  const moving = (now: number) =>
    zoom != null ||
    fading.size > 0 ||
    [...outlines.values()].some((outline) => now - outline.start < OUTLINE_MS)

  function render(now: number) {
    frame = 0
    if (zoom) {
      const t = Math.min(1, (now - zoom.start) / ZOOM_MS)
      shown = blendCamera(zoom.from, zoom.to, t)
      if (t >= 1) zoom = null
    }
    if (!shown) return
    applyCamera(shown, now)
    if (moving(now) && globalThis.requestAnimationFrame) frame = requestAnimationFrame(render)
  }

  const sameCamera = (one: Camera | null, two: Camera) =>
    one != null &&
    (Object.keys(two) as Array<keyof Camera>).every(
      (name) => Math.abs(one[name] - two[name]) < 1e-9,
    )

  function moveCamera(goal: Camera, animate: boolean) {
    const now = performance.now()
    if (!sameCamera(target, goal)) {
      target = goal
      if (animate && shown) zoom = { from: shown, to: goal, start: now }
      else {
        zoom = null
        shown = goal
      }
    }
    if (frame) return
    if (animate && moving(now)) frame = requestAnimationFrame(render)
    else render(now)
  }

  let resizing = false

  function draw(next: Scene) {
    scene = next
    if (!size.width) {
      size = { width: svg.clientWidth, height: svg.clientHeight }
    }
    const width = size.width || 640
    const height = size.height || 240
    write(svg, "viewBox", `${width}x${height}`, () =>
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`),
    )
    const frameWidth = next.frame.east - next.frame.west
    const frameHeight = next.frame.north - next.frame.south
    // A rotated level turns a quarter clockwise and draws latitude at twice the
    // scale of longitude, so every level shows the same 2:1 frame of squares.
    const fit = next.rotated
      ? Math.min((width - 2 * MAP_PAD) / (2 * frameHeight), (height - 2 * MAP_PAD) / frameWidth)
      : Math.min((width - 2 * MAP_PAD) / frameWidth, (height - 2 * MAP_PAD) / frameHeight)
    const goal: Camera = {
      turn: next.rotated ? Math.PI / 2 : 0,
      kx: fit,
      ky: next.rotated ? 2 * fit : fit,
      cx: (next.frame.west + next.frame.east) / 2,
      cy: -(next.frame.south + next.frame.north) / 2,
      sx: width / 2,
      sy: height / 2,
    }
    const byLayer = new Map<string, SceneCell[]>()
    const labelled = new Map<string, SceneCell[]>()
    for (const cell of next.cells) {
      byLayer.set(cell.layer, [...(byLayer.get(cell.layer) ?? []), cell])
      if (cell.label) labelled.set(cell.layer, [...(labelled.get(cell.layer) ?? []), cell])
    }
    const group = () => {
      const node = svgEl("g", "steptrace__geohash-layer")
      node.dataset.motionItem = ""
      return { group: node, items: new Map<string, SVGElement>() }
    }
    const levels = keyed(levelViews, [...byLayer.keys()], cellLayer, group)
    ;[...byLayer.values()].forEach((cells, index) => {
      const view = levels[index]
      for (const cell of cells) {
        let rect = view.items.get(cell.key)
        if (!rect) {
          rect = svgEl("rect", "steptrace__geohash-cell-box")
          rect.setAttribute("x", String(cell.box.west))
          rect.setAttribute("y", String(-cell.box.north))
          rect.setAttribute("width", String(cell.box.east - cell.box.west))
          rect.setAttribute("height", String(cell.box.north - cell.box.south))
          view.group.append(rect)
          view.items.set(cell.key, rect)
          cellSizes.set(view.group, {
            width: cell.box.east - cell.box.west,
            height: cell.box.north - cell.box.south,
          })
        }
        setData(rect, "state", cell.state)
      }
    })
    const labels = keyed(labelViews, [...labelled.keys()], labelLayer, group)
    ;[...labelled.values()].forEach((cells, index) => {
      const view = labels[index]
      for (const cell of cells) {
        let text = view.items.get(cell.key)
        if (!text) {
          text = svgEl("text", "steptrace__geohash-char")
          text.setAttribute("text-anchor", "middle")
          text.setAttribute("dominant-baseline", "central")
          const label = svgEl("tspan", "steptrace__geohash-name")
          const meta = svgEl("tspan", "steptrace__node-meta steptrace__geohash-meta")
          text.append(label, meta)
          view.group.append(text)
          view.items.set(cell.key, text)
        }
        const [label, meta] = text.children as unknown as [SVGTSpanElement, SVGTSpanElement]
        const lon = (cell.box.west + cell.box.east) / 2
        const lat = (cell.box.south + cell.box.north) / 2
        const lift = cell.meta ? 9 : 0
        setData(text, "role", cell.meta ? "hash" : "char")
        setText(label, cell.label)
        setText(meta, cell.meta ?? "")
        anchors.set(text as SVGTextElement, {
          lon,
          lat,
          lift,
          width: cell.box.east - cell.box.west,
          height: cell.box.north - cell.box.south,
          fits: cell.meta ? 52 : 18,
        })
      }
    })

    const animate = !resizing && !shell.reducedMotion()
    const now = performance.now()
    for (const [kind, box] of [
      ["parent", next.parent],
      ["range", next.range],
    ] as const) {
      const outline = outlines.get(kind)
      if (!box) {
        if (!outline) continue
        outlines.delete(kind)
        fading.add(outline)
        presence.exit(outline.group)
        continue
      }
      if (!outline) {
        const group = svgEl("g", `steptrace__node steptrace__geohash-${kind}`)
        const path = svgEl("path", "steptrace__geohash-outline") as SVGPathElement
        group.append(path)
        outlineLayer.append(group)
        presence.enter(group)
        outlines.set(kind, { group, path, from: box, to: box, start: -Infinity })
        continue
      }
      if (
        Object.keys(box).every((side) => outline.to[side as keyof Box] === box[side as keyof Box])
      )
        continue
      outline.from = animate ? outlineBox(outline, now) : box
      outline.to = box
      outline.start = animate ? now : -Infinity
    }
    moveCamera(goal, animate)

    groups.forEach((group, char) => {
      const bits = next.bits.slice(char * 5, char * 5 + 5).join("")
      const letter = next.chars[char]
      const current =
        next.current != null && Math.floor(next.current / 5) === char ? next.current % 5 : -1
      const changed = `${bits}|${current}|${letter ?? ""}`
      if (group.shown === changed) return
      group.shown = changed
      group.bits.paint(
        Array.from({ length: 5 }, (_, offset): CellPaint => {
          const index = char * 5 + offset
          const bit = next.bits[index]
          const axis = isLonBit(index) ? "lon" : "lat"
          return {
            value: bit == null ? null : String(bit),
            key: `b${index}`,
            label: axis,
            state: index === next.current ? "current" : "",
            ariaLabel: `bit ${index}, ${axis === "lon" ? "longitude" : "latitude"}, ${
              bit == null ? "not encoded" : bit
            }`,
          }
        }),
      )
      group.char.paint([
        {
          value: letter ?? null,
          key: `c${char}`,
          label: letter ? `= ${GEOHASH_BASE32.indexOf(letter)}` : "",
          state: next.current === char * 5 + 4 ? "found" : "",
          ariaLabel: `character ${char + 1}, ${
            letter ? `${letter}, value ${GEOHASH_BASE32.indexOf(letter)}` : "not encoded"
          }`,
        },
      ])
    })
    const axes = next.rotated ? "lat →, lon ↓" : "lon →, lat ↑"
    write(mapLabel, "rail", `${next.place}|${axes}`, () =>
      setRailLabel(mapLabel, "Cell", `${next.place} · ${axes}`),
    )
    write(bitsLabel, "rail", next.detail, () =>
      setRailLabel(bitsLabel, "Bits → base-32", next.detail),
    )
    const description = `Geohash map, ${next.place}, with point ${format(point.lon)}, ${format(point.lat)}`
    write(svg, "aria", description, () => svg.setAttribute("aria-label", description))
    write(shell, "counter", next.chars, () =>
      shell.setCounter(String(next.chars.length), ` / ${precision} chars`),
    )
  }

  function readPoint() {
    const rawLon = lonInput.value.trim()
    const rawLat = latInput.value.trim()
    if (!rawLon && !rawLat) return point
    const lon = Number(rawLon)
    const lat = Number(rawLat)
    if (!rawLon || !rawLat || !Number.isFinite(lon) || !Number.isFinite(lat)) {
      shell.status.textContent = "Enter both a longitude and a latitude."
      return null
    }
    if (lon < -180 || lon >= 180 || lat < -90 || lat > 90) {
      shell.status.textContent = "Longitude must be in [−180, 180) and latitude in [−90, 90]."
      return null
    }
    return { lon, lat }
  }

  function onEncode() {
    const next = readPoint()
    if (!next) return
    point = next
    const hash = encodeGeohash(point.lon, point.lat, precision)
    shell.status.textContent = `Encoded (${format(point.lon)}, ${format(point.lat)}) as ${hash}: ${
      precision * 5
    } bits alternating longitude and latitude, five bits per character.`
    player.play(encodeScenes(point.lon, point.lat, precision).map((step) => () => draw(step)))
  }

  function onNeighbours() {
    const next = readPoint()
    if (!next) return
    point = next
    const cover = neighbourScene(point.lon, point.lat, precision)
    shell.status.textContent = `${cover.chars} and its ${cover.neighbours} neighbours. ${
      cover.breaks
        ? `${cover.breaks} share a shorter prefix because a cell boundary lies between them`
        : "All share its parent prefix"
    }, so a radius query scans every cell in the cover and filters by distance.`
    player.play([() => draw(cover)])
  }

  function onReset() {
    point = { lon: config.lon, lat: config.lat }
    lonInput.value = ""
    latInput.value = ""
    shell.status.textContent =
      "Five bisections, alternating longitude and latitude, name one character."
    player.play([() => draw(encodeScenes(point.lon, point.lat, precision)[0])])
  }

  shell.listen(svg as unknown as HTMLElement, "click", (event) => {
    const pointer = event as MouseEvent
    const box = svg.getBoundingClientRect()
    if (!box.width || !shown) return
    const { a, b, c, d, e, f } = cameraMatrix(shown)
    const x = pointer.clientX - box.left - svg.clientLeft - e
    const y = pointer.clientY - box.top - svg.clientTop - f
    const det = a * d - b * c
    const lon = (d * x - c * y) / det
    const lat = -(a * y - b * x) / det
    if (lon < -180 || lon >= 180 || lat < -90 || lat > 90) return
    lonInput.value = format(lon)
    latInput.value = format(lat)
  })
  shell.listen(encode, "click", onEncode)
  shell.listen(neighbours, "click", onNeighbours)
  shell.listen(reset, "click", onReset)
  onEnter(shell, lonInput, onEncode)
  onEnter(shell, latInput, onEncode)

  const observer =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(([entry]) => {
          const next = {
            width: Math.round(entry.contentRect.width),
            height: Math.round(entry.contentRect.height),
          }
          if (next.width === size.width && next.height === size.height) return
          size = next
          resizing = true
          draw(scene)
          resizing = false
        })
  observer?.observe(svg)
  onReset()
  const handle = shell.finish()
  return {
    destroy() {
      observer?.disconnect()
      globalThis.cancelAnimationFrame?.(frame)
      player.destroy()
      presence.destroy()
      handle.destroy()
    },
  }
}
