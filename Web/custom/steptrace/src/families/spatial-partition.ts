import { el } from "../render"
import type { MountHandle } from "../types"
import { createPresence, createStructureShell, onEnter } from "./interactive-structure"

export interface QuadtreePoint {
  x: number
  y: number
}

export interface QuadtreeConfig {
  points: QuadtreePoint[]
  capacity: number
}

interface Region {
  x: number
  y: number
  size: number
  depth: number
  points: QuadtreePoint[]
  children: Region[] | null
}

const SVG_NS = "http://www.w3.org/2000/svg"
const DOMAIN = 100
const MAX_DEPTH = 5
const MAX_POINTS = 24
const DEFAULT_QUERY: QueryBox = { x: 40, y: 40, width: 45, height: 45 }
const DRAG_THRESHOLD = 2

interface QueryBox {
  x: number
  y: number
  width: number
  height: number
}
// The first default insert lands in the full NE leaf, so the opening step shows
// a single local split; later empty inserts are random.
const DEMO_POINT: QuadtreePoint = { x: 62, y: 90 }

function svgEl(name: string, className: string) {
  const node = document.createElementNS(SVG_NS, name)
  node.setAttribute("class", className)
  return node
}

function leaf(x: number, y: number, size: number, depth: number): Region {
  return { x, y, size, depth, points: [], children: null }
}

function contains(region: Region, point: QuadtreePoint) {
  return (
    point.x >= region.x &&
    point.x < region.x + region.size &&
    point.y >= region.y &&
    point.y < region.y + region.size
  )
}

function quadrantName(index: number) {
  return ["SW", "SE", "NW", "NE"][index]
}

function split(region: Region) {
  const half = region.size / 2
  region.children = [
    leaf(region.x, region.y, half, region.depth + 1),
    leaf(region.x + half, region.y, half, region.depth + 1),
    leaf(region.x, region.y + half, half, region.depth + 1),
    leaf(region.x + half, region.y + half, half, region.depth + 1),
  ]
}

function insertPoint(
  root: Region,
  point: QuadtreePoint,
  capacity: number,
  splits: Set<Region>,
  path: string[],
) {
  let region = root
  while (true) {
    if (region.children) {
      const index = region.children.findIndex((child) => contains(child, point))
      path.push(quadrantName(index))
      region = region.children[index]
      continue
    }
    region.points.push(point)
    if (region.points.length <= capacity || region.depth >= MAX_DEPTH) return
    split(region)
    splits.add(region)
    const moved = region.points
    region.points = []
    for (const item of moved) {
      const child = region.children!.find((candidate) => contains(candidate, item))!
      child.points.push(item)
    }
    const crowded = region.children!.find((child) => child.points.length > capacity)
    if (!crowded) return
    // Every point landed in one child: split that child again.
    crowded.points = []
    for (const item of moved) {
      if (!contains(crowded, item)) continue
      insertPoint(crowded, item, capacity, splits, [])
    }
    return
  }
}

function leaves(region: Region): Region[] {
  return region.children ? region.children.flatMap(leaves) : [region]
}

function depthOf(region: Region): number {
  return region.children ? 1 + Math.max(...region.children.map(depthOf)) : 0
}

function intersectsQuery(region: Region, query: QueryBox) {
  return !(
    region.x + region.size <= query.x ||
    region.x >= query.x + query.width ||
    region.y + region.size <= query.y ||
    region.y >= query.y + query.height
  )
}

function insideQuery(point: QuadtreePoint, query: QueryBox) {
  return (
    point.x >= query.x &&
    point.x <= query.x + query.width &&
    point.y >= query.y &&
    point.y <= query.y + query.height
  )
}

export function mountQuadtree(root: HTMLElement, config: QuadtreeConfig): MountHandle {
  const shell = createStructureShell(
    root,
    "quadtree",
    "PR quadtree",
    "Interactive point-region quadtree",
    "spatial-partition",
    "steptrace__quadtree",
  )
  const svg = svgEl("svg", "steptrace__quadtree-map")
  svg.setAttribute("viewBox", `0 0 ${DOMAIN} ${DOMAIN}`)
  svg.setAttribute("role", "img")
  const regionLayer = svgEl("g", "steptrace__quadtree-regions")
  const queryLayer = svgEl("g", "steptrace__quadtree-query-layer")
  queryLayer.dataset.motionItem = ""
  const queryRect = svgEl("rect", "steptrace__quadtree-query")
  queryLayer.append(queryRect)
  const pointLayer = svgEl("g", "steptrace__quadtree-points")
  svg.append(regionLayer, queryLayer, pointLayer)
  const frame = el("div", "steptrace__quadtree-frame")
  frame.append(svg)
  shell.stage.append(frame)
  shell.legend(
    [
      { label: "Click to Insert", mark: "quadtree-new", shape: "dot" },
      { label: "Drag to Query", mark: "quadtree-query", shape: "box" },
      { label: "Point in Range", mark: "quadtree-hit", shape: "dot" },
    ],
    "Quadtree interaction legend",
  )

  const xInput = shell.input("Point x", "x", 3)
  const yInput = shell.input("Point y", "y", 3)
  for (const input of [xInput, yInput]) {
    input.type = "number"
    input.min = "0"
    input.max = String(DOMAIN - 1)
    input.step = "1"
  }
  const insert = shell.button("Insert", true)
  const queryButton = shell.button("Range query")
  const reset = shell.button("Reset")
  shell.controls.append(xInput, yInput, insert, queryButton, reset)

  let tree = leaf(0, 0, DOMAIN, 0)
  let splits = new Set<Region>()
  let added: QuadtreePoint | null = null
  let querying = false
  let usedDemo = false
  let count = 0
  let query: QueryBox = { ...DEFAULT_QUERY }
  let dragStart: QuadtreePoint | null = null
  let drafting = false
  const regionViews = new Map<string, SVGElement>()
  const pointViews = new Map<QuadtreePoint, SVGElement>()
  const presence = createPresence(shell.reducedMotion)

  function showQuery(visible: boolean) {
    queryLayer.dataset.exiting = visible ? "0" : "1"
  }

  // Regions and points persist between paints, so a split fades its parent out
  // and its quadrants in while every other leaf and point stays in place.
  function keyed<K>(
    layer: SVGElement,
    views: Map<K, SVGElement>,
    keys: readonly K[],
    shape: string,
    className: string,
  ) {
    const kept = new Set(keys)
    for (const [key, item] of views) {
      if (kept.has(key)) continue
      views.delete(key)
      presence.exit(item)
    }
    return keys.map((key) => {
      let item = views.get(key)
      if (!item) {
        item = svgEl("g", "steptrace__quadtree-item")
        item.dataset.motionItem = ""
        item.append(svgEl(shape, className))
        layer.append(item)
        views.set(key, item)
        presence.enter(item)
      }
      return item.firstElementChild as SVGElement
    })
  }

  function placeQuery(box: QueryBox) {
    queryRect.setAttribute("x", String(box.x))
    queryRect.setAttribute("y", String(DOMAIN - box.y - box.height))
    queryRect.setAttribute("width", String(box.width))
    queryRect.setAttribute("height", String(box.height))
  }

  function load() {
    tree = leaf(0, 0, DOMAIN, 0)
    for (const point of config.points) insertPoint(tree, point, config.capacity, new Set(), [])
    count = config.points.length
    splits = new Set()
    added = null
    querying = false
    usedDemo = false
  }

  function paint(message: string) {
    const regions = leaves(tree)
    const regionShapes = keyed(
      regionLayer,
      regionViews,
      regions.map((region) => `${region.x}:${region.y}:${region.size}`),
      "rect",
      "steptrace__quadtree-region",
    )
    regions.forEach((region, index) => {
      const rect = regionShapes[index]
      rect.setAttribute("x", String(region.x))
      rect.setAttribute("y", String(DOMAIN - region.y - region.size))
      rect.setAttribute("width", String(region.size))
      rect.setAttribute("height", String(region.size))
      const fromSplit = [...splits].some(
        (parent) => parent.children?.includes(region) || parent === region,
      )
      rect.dataset.state = querying
        ? intersectsQuery(region, query)
          ? "visited"
          : "pruned"
        : fromSplit
          ? "split"
          : ""
    })
    const points = regions.flatMap((region) => region.points)
    const pointShapes = keyed(pointLayer, pointViews, points, "circle", "steptrace__quadtree-point")
    points.forEach((point, index) => {
      const dot = pointShapes[index]
      dot.setAttribute("cx", String(point.x))
      dot.setAttribute("cy", String(DOMAIN - point.y))
      dot.dataset.state =
        querying && insideQuery(point, query) ? "hit" : point === added ? "new" : ""
    })
    placeQuery(query)
    showQuery(querying || drafting)
    svg.setAttribute(
      "aria-label",
      `Quadtree with ${count} points in ${regions.length} leaf regions, depth ${depthOf(tree)}`,
    )
    shell.setCounter(String(count), ` points · ${regions.length} leaves`)
    shell.status.textContent = message
  }

  function readPoint(): QuadtreePoint | null {
    const rawX = xInput.value.trim()
    const rawY = yInput.value.trim()
    if (!rawX && !rawY) {
      if (!usedDemo) {
        usedDemo = true
        return { ...DEMO_POINT }
      }
      return {
        x: Math.floor(Math.random() * DOMAIN),
        y: Math.floor(Math.random() * DOMAIN),
      }
    }
    const x = Number(rawX)
    const y = Number(rawY)
    const valid = (value: number) => Number.isInteger(value) && value >= 0 && value < DOMAIN
    if (!valid(x) || !valid(y)) {
      paint(`x and y must be integers from 0 to ${DOMAIN - 1}.`)
      return null
    }
    return { x, y }
  }

  function onInsert(at?: QuadtreePoint) {
    if (count >= MAX_POINTS) {
      paint(`The review quadtree is capped at ${MAX_POINTS} points.`)
      return
    }
    const point = at ?? readPoint()
    if (!point) return
    xInput.value = ""
    yInput.value = ""
    splits = new Set()
    querying = false
    const path: string[] = []
    insertPoint(tree, point, config.capacity, splits, path)
    added = point
    count++
    const route = path.length ? path.join(" → ") : "root"
    paint(
      splits.size
        ? `Insert (${point.x}, ${point.y}) via ${route}: the leaf exceeded ${config.capacity} points and split into four quadrants. Other leaves kept their bounds.`
        : `Insert (${point.x}, ${point.y}) via ${route}: the leaf had room, so no region changed.`,
    )
  }

  function onQuery() {
    querying = true
    splits = new Set()
    added = null
    const regions = leaves(tree)
    const visited = regions.filter((region) => intersectsQuery(region, query))
    const hits = regions
      .flatMap((region) => region.points)
      .filter((point) => insideQuery(point, query))
    const box = `[${query.x}, ${query.x + query.width}] × [${query.y}, ${query.y + query.height}]`
    paint(
      `Range query ${box}: ${visited.length} of ${regions.length} leaves intersect the box and are checked. ${regions.length - visited.length} are pruned without reading a point. ${hits.length} point${hits.length === 1 ? "" : "s"} fall inside.`,
    )
  }

  load()
  paint(
    `${config.points.length} points with bucket capacity ${config.capacity}. Click the map to insert a point, or drag to query a range.`,
  )
  // Map input: a click inserts a point there, and a drag draws the range to query.
  function domainPoint(event: PointerEvent): QuadtreePoint {
    const rect = svg.getBoundingClientRect()
    const clamp = (value: number) => Math.min(DOMAIN - 1, Math.max(0, Math.round(value)))
    return {
      x: clamp(((event.clientX - rect.left) / rect.width) * DOMAIN),
      y: clamp(DOMAIN - ((event.clientY - rect.top) / rect.height) * DOMAIN),
    }
  }
  function boxFrom(a: QuadtreePoint, b: QuadtreePoint): QueryBox {
    return {
      x: Math.min(a.x, b.x),
      y: Math.min(a.y, b.y),
      width: Math.abs(a.x - b.x),
      height: Math.abs(a.y - b.y),
    }
  }
  const map = svg as unknown as HTMLElement
  shell.listen(map, "pointerdown", (event) => {
    const pointer = event as PointerEvent
    dragStart = domainPoint(pointer)
    drafting = false
    svg.setPointerCapture(pointer.pointerId)
  })
  shell.listen(map, "pointermove", (event) => {
    if (!dragStart) return
    const box = boxFrom(dragStart, domainPoint(event as PointerEvent))
    if (!drafting && Math.max(box.width, box.height) < DRAG_THRESHOLD) return
    drafting = true
    placeQuery(box)
    showQuery(true)
  })
  shell.listen(map, "pointerup", (event) => {
    if (!dragStart) return
    const end = domainPoint(event as PointerEvent)
    const box = boxFrom(dragStart, end)
    dragStart = null
    const drew = drafting
    drafting = false
    if (drew && box.width > 0 && box.height > 0) {
      query = box
      onQuery()
      return
    }
    onInsert(end)
  })
  shell.listen(map, "pointercancel", () => {
    dragStart = null
    drafting = false
    showQuery(querying)
  })
  shell.listen(insert, "click", () => onInsert())
  onEnter(shell, xInput, () => onInsert())
  onEnter(shell, yInput, () => onInsert())
  shell.listen(queryButton, "click", onQuery)
  shell.listen(reset, "click", () => {
    load()
    query = { ...DEFAULT_QUERY }
    xInput.value = ""
    yInput.value = ""
    paint("Reset to the initial five points.")
  })
  const syncScale = () => {
    const width = svg.getBoundingClientRect().width
    if (width > 0) svg.style.setProperty("--_quadtree-scale", String(DOMAIN / width))
  }
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(syncScale)
  syncScale()
  observer?.observe(svg)
  const handle = shell.finish()
  return {
    destroy() {
      observer?.disconnect()
      presence.destroy()
      handle.destroy()
    },
  }
}
