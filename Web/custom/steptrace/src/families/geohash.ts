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
  box: Box
  label: string
  meta?: string
  state: "" | "excluded" | "found" | "break"
}

interface Scene {
  frame: Box
  cells: SceneCell[]
  range: Box | null
  bits: number[]
  current: number | null
  chars: string
  detail: string
}

const SVG_NS = "http://www.w3.org/2000/svg"
export const GEOHASH_BASE32 = "0123456789bcdefghjkmnpqrstuvwxyz"
const WORLD: Box = { west: -180, east: 180, south: -90, north: 90 }
const MAP_PAD = 12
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
    box: cellOf(prefix + char),
    label: char,
    state: "",
  }))
}

// One scene per bisection, plus a zoom scene each time a character completes:
// the finished cell becomes the frame and its own 32 cells appear inside it.
function encodeScenes(lon: number, lat: number, precision: number): Scene[] {
  const scenes: Scene[] = []
  const bits: number[] = []
  let prefix = ""
  let previous: SceneCell[] = []
  for (let char = 0; char < precision; char++) {
    const frame = cellOf(prefix)
    const cells = subcells(prefix)
    const zoomFrom = previous.map((cell) =>
      cell.key === prefix
        ? { ...cell, label: "", state: "found" as const }
        : { ...cell, state: "excluded" as const },
    )
    scenes.push({
      frame,
      cells: [...zoomFrom, ...cells],
      range: frame,
      bits: [...bits],
      current: null,
      chars: prefix,
      detail: prefix ? `zoom into cell ${prefix}` : "whole world",
    })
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
      scenes.push({
        frame,
        cells: cells.map((cell) => ({
          ...cell,
          state: within(cell.box, shown) ? (done ? "found" : "") : "excluded",
        })),
        range: shown,
        bits: [...bits],
        current: index,
        chars: done ? prefix + GEOHASH_BASE32[value] : prefix,
        detail: `bit ${index} · ${lonAxis ? "lon" : "lat"} ${format(coordinate)} ${
          upper ? "≥" : "<"
        } ${format(mid)} → ${upper ? 1 : 0}`,
      })
    }
    previous = cells
    prefix += GEOHASH_BASE32[value]
  }
  return scenes
}

function sharedPrefix(a: string, b: string) {
  let length = 0
  while (length < a.length && a[length] === b[length]) length++
  return length
}

function neighbourScene(lon: number, lat: number, precision: number): Scene & { breaks: number } {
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
        box,
        label: neighbour,
        meta: isCenter ? "point" : `prefix ${shared}`,
        state: isCenter ? "found" : broken ? "break" : "",
      })
    }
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
    cells,
    range: null,
    bits,
    current: null,
    chars: hash,
    detail: `3 × 3 cover around ${hash}`,
    breaks,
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
  const cellLayer = svgEl("g", "steptrace__geohash-cells")
  const rangeLayer = svgEl("g", "steptrace__geohash-ranges")
  const labelLayer = svgEl("g", "steptrace__geohash-labels")
  const pointView = svgEl("g", "steptrace__node steptrace__geohash-point")
  const pointDot = svgEl("circle", "steptrace__geohash-dot")
  pointView.append(pointDot)
  svg.append(cellLayer, rangeLayer, labelLayer, pointView)
  const bitsLabel = el("div", "steptrace__rail-label")
  const groupsWrap = el("div", "steptrace__geohash-groups")
  shell.stage.append(mapLabel, svg, bitsLabel, groupsWrap)
  // Each character owns a column: its five interleaved bits above the base-32
  // character they name.
  const groups = Array.from({ length: precision }, (_, char) => {
    const column = el("div", "steptrace__geohash-group")
    groupsWrap.append(column)
    const bits = createIndexedBoard(column, 5, `Bits ${char * 5} to ${char * 5 + 4}`)
    const letter = createIndexedBoard(column, 1, `Character ${char + 1}`)
    bits.element.classList.add("steptrace__geohash-bits")
    letter.element.classList.add("steptrace__geohash-char-cell")
    return { bits, char: letter }
  })
  shell.legend(
    [
      { label: "Point", mark: "geohash-point", shape: "dot" },
      { label: "Remaining Range", mark: "geohash-range", shape: "box" },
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
  const cellViews = new Map<string, { group: SVGElement; rect: SVGElement }>()
  const labelViews = new Map<string, { group: SVGElement; label: SVGElement; meta: SVGElement }>()
  const rangeViews = new Map<string, { group: SVGElement; rect: SVGElement }>()
  let point = { lon: config.lon, lat: config.lat }
  let scene: Scene = encodeScenes(point.lon, point.lat, precision)[0]
  let mapping = { scale: 1, x: 0, y: 0 }

  const place = (element: SVGElement, transform: string) => {
    element.style.transform = transform
  }

  function keyed<V extends { group: SVGElement }>(
    views: Map<string, V>,
    keys: readonly string[],
    layer: SVGElement,
    build: () => V,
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
        view = build()
        layer.append(view.group)
        views.set(key, view)
        presence.enter(view.group)
      }
      return view
    })
  }

  const unitRect = (className: string) => {
    const rect = svgEl("rect", className)
    rect.setAttribute("width", "1")
    rect.setAttribute("height", "1")
    return rect
  }

  function draw(next: Scene) {
    scene = next
    const box = svg.getBoundingClientRect()
    const width = Math.round(box.width) || 640
    const height = Math.round(box.height) || 240
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`)
    const frameWidth = next.frame.east - next.frame.west
    const frameHeight = next.frame.north - next.frame.south
    const scale = Math.min((width - 2 * MAP_PAD) / frameWidth, (height - 2 * MAP_PAD) / frameHeight)
    mapping = {
      scale,
      x: (width - frameWidth * scale) / 2 - next.frame.west * scale,
      y: (height - frameHeight * scale) / 2 + next.frame.north * scale,
    }
    const at = (lon: number, lat: number) => ({
      x: mapping.x + lon * scale,
      y: mapping.y - lat * scale,
    })
    const boxTransform = (cell: Box) => {
      const corner = at(cell.west, cell.north)
      return `translate(${corner.x}px, ${corner.y}px) scale(${(cell.east - cell.west) * scale}, ${
        (cell.north - cell.south) * scale
      })`
    }

    const keys = next.cells.map((cell) => cell.key)
    const cells = keyed(cellViews, keys, cellLayer, () => {
      const group = svgEl("g", "steptrace__node steptrace__geohash-cell")
      const rect = unitRect("steptrace__geohash-cell-box")
      group.append(rect)
      return { group, rect }
    })
    const labels = keyed(labelViews, keys, labelLayer, () => {
      const group = svgEl("g", "steptrace__node steptrace__geohash-label")
      const label = svgEl("text", "steptrace__geohash-char")
      const meta = svgEl("text", "steptrace__node-meta steptrace__geohash-meta")
      for (const text of [label, meta]) {
        text.setAttribute("text-anchor", "middle")
        text.setAttribute("dominant-baseline", "central")
      }
      group.append(label, meta)
      return { group, label, meta }
    })
    next.cells.forEach((cell, index) => {
      const view = cells[index]
      place(view.rect, boxTransform(cell.box))
      view.group.dataset.state = cell.state
      const center = at((cell.box.west + cell.box.east) / 2, (cell.box.south + cell.box.north) / 2)
      const text = labels[index]
      text.group.dataset.state = cell.state
      text.group.dataset.role = cell.meta ? "hash" : "char"
      text.label.textContent = cell.label
      text.meta.textContent = cell.meta ?? ""
      const lift = cell.meta ? 9 : 0
      place(text.label, `translate(${center.x}px, ${center.y - lift}px)`)
      place(text.meta, `translate(${center.x}px, ${center.y + lift + 2}px)`)
    })

    const ranges = keyed(rangeViews, next.range ? ["range"] : [], rangeLayer, () => {
      const group = svgEl("g", "steptrace__node steptrace__geohash-range")
      const rect = unitRect("steptrace__geohash-range-box")
      group.append(rect)
      return { group, rect }
    })
    if (next.range) place(ranges[0].rect, boxTransform(next.range))

    const dot = at(point.lon, point.lat)
    place(pointView, `translate(${dot.x}px, ${dot.y}px)`)

    groups.forEach((group, char) => {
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
      const letter = next.chars[char]
      group.char.paint([
        {
          value: letter ?? null,
          key: `c${char}`,
          label: letter ? `= ${GEOHASH_BASE32.indexOf(letter)}` : "",
          state: letter ? "found" : "",
          ariaLabel: `character ${char + 1}, ${
            letter ? `${letter}, value ${GEOHASH_BASE32.indexOf(letter)}` : "not encoded"
          }`,
        },
      ])
    })
    setRailLabel(mapLabel, "Cell", next.chars || "world")
    setRailLabel(bitsLabel, "Bits → base-32", next.detail)
    svg.setAttribute(
      "aria-label",
      `Geohash map of cell ${next.chars || "world"} with point ${format(point.lon)}, ${format(point.lat)}`,
    )
    shell.setCounter(String(next.chars.length), ` / ${precision} chars`)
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
    shell.status.textContent = `${cover.chars} and its ${cover.cells.length - 1} neighbours. ${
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
    if (!box.width) return
    const x = pointer.clientX - box.left
    const y = pointer.clientY - box.top
    const lon = (x - mapping.x) / mapping.scale
    const lat = (mapping.y - y) / mapping.scale
    if (lon < -180 || lon >= 180 || lat < -90 || lat > 90) return
    lonInput.value = format(lon)
    latInput.value = format(lat)
    onEncode()
  })
  shell.listen(encode, "click", onEncode)
  shell.listen(neighbours, "click", onNeighbours)
  shell.listen(reset, "click", onReset)
  onEnter(shell, lonInput, onEncode)
  onEnter(shell, latInput, onEncode)

  const observer =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => draw(scene))
  observer?.observe(svg)
  onReset()
  const handle = shell.finish()
  return {
    destroy() {
      observer?.disconnect()
      player.destroy()
      presence.destroy()
      handle.destroy()
    },
  }
}
