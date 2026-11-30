import { adjacency, normalizeGraph } from "../graph"
import { GRAPH_EDGE_ARROW_GAP_PX, GRAPH_NODE_RADIUS_PX } from "../graph-node"
import { el } from "../render"
import type { MountHandle } from "../types"
import { createIndexedBoard, createItemMotion, createStructureShell } from "./interactive-structure"
import { createTreeView } from "./tree-view"

const SVG_NS = "http://www.w3.org/2000/svg"
const VERTICES = ["0", "1", "2", "3"] as const
const INITIAL_EDGES = [
  ["0", "1"],
  ["0", "2"],
  ["1", "3"],
  ["2", "3"],
] as const
const CHANGE_MS = 520
const VIEW_WIDTH = 580
const VIEW_HEIGHT = 136
const INSET = GRAPH_NODE_RADIUS_PX + 8
let graphRepresentationId = 0

function svgElement<K extends keyof SVGElementTagNameMap>(
  kind: K,
  attributes: Record<string, string | number> = {},
) {
  const node = document.createElementNS(SVG_NS, kind)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value))
  return node
}

function edgeKey(from: string, to: string) {
  return `${from}|${to}`
}

export function mountGraphRepresentation(root: HTMLElement): MountHandle {
  const shell = createStructureShell(
    root,
    "graph",
    "graph",
    "Interactive directed unweighted graph storage inspector",
    "graph-representation",
    "steptrace__graph-representation",
  )
  const edges: Array<{ from: string; to: string }> = INITIAL_EDGES.map(([from, to]) => ({
    from,
    to,
  }))
  let changedEdge: string | null = null
  let changeTimer: ReturnType<typeof setTimeout> | null = null

  const topology = el("section", "steptrace__graph-rep-topology")
  topology.setAttribute("aria-label", "Directed graph topology")
  const svg = svgElement("svg", {
    class: "steptrace__graph-rep-svg",
    viewBox: `0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`,
    role: "img",
    "aria-label": "Directed graph with vertices 0 through 3",
  })
  const markerId = `steptrace-graph-rep-arrow-${++graphRepresentationId}`
  const marker = svgElement("marker", {
    id: markerId,
    viewBox: "0 0 6 6",
    refX: 6,
    refY: 3,
    markerWidth: 5,
    markerHeight: 5,
    markerUnits: "strokeWidth",
    orient: "auto-start-reverse",
  })
  marker.append(
    svgElement("path", { class: "steptrace__graph-rep-arrow", d: "M 0 0 L 6 3 L 0 6 Z" }),
  )
  const defs = svgElement("defs")
  defs.append(marker)
  svg.append(defs)
  topology.append(svg)
  const view = createTreeView(svg, {
    nodeClass: "steptrace__graph-rep-node",
    edgeClass: "steptrace__graph-rep-edge",
    targetGap: GRAPH_EDGE_ARROW_GAP_PX,
    reducedMotion: () => shell.reducedMotion(),
  })
  let viewWidth = VIEW_WIDTH
  let viewHeight = VIEW_HEIGHT

  const layout = normalizeGraph({
    directed: true,
    start: "0",
    nodes: VERTICES.map((id) => ({ id })),
    edges: INITIAL_EDGES.map(([from, to]) => ({ from, to })),
  })
  const xs = layout.nodes.map((node) => node.x)
  const ys = layout.nodes.map((node) => node.y)
  const [minX, maxX, minY, maxY] = [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...ys),
    Math.max(...ys),
  ]
  const place = (value: number, min: number, max: number, extent: number) =>
    max > min ? INSET + ((value - min) / (max - min)) * (extent - 2 * INSET) : extent / 2
  const positionOf = (vertex: string) => {
    const node = layout.nodes.find((candidate) => candidate.id === vertex)!
    return {
      x: place(node.x, minX, maxX, viewWidth),
      y: place(node.y, minY, maxY, viewHeight),
    }
  }

  const storage = el("div", "steptrace__graph-rep-storage")
  const matrixPanel = el("section", "steptrace__graph-rep-group steptrace__graph-rep-matrix")
  const lists = el("div", "steptrace__graph-rep-lists")
  const listPanel = el("section", "steptrace__graph-rep-group steptrace__graph-rep-list")
  const edgePanel = el("section", "steptrace__graph-rep-group steptrace__graph-rep-edge-list")
  const panel = (target: HTMLElement, title: string, label: string) => {
    target.setAttribute("aria-label", label)
    const heading = el("h3", "steptrace__graph-rep-heading")
    heading.textContent = title
    target.append(heading)
  }
  panel(listPanel, "Adjacency list", "Adjacency list representation")
  panel(matrixPanel, "0 / 1 matrix", "Adjacency matrix representation")
  panel(edgePanel, "Edge list", "Ordered edge list representation")

  const list = createIndexedBoard(listPanel, VERTICES.length, "Adjacency list rows by vertex")
  list.element.classList.add("steptrace__graph-rep-list-body")

  const matrixWrap = el("div", "steptrace__dp-wrap steptrace__graph-rep-matrix-wrap")
  const matrix = el("table", "steptrace__dp steptrace__graph-rep-matrix-table")
  matrix.setAttribute("aria-label", "Rows are from vertices and columns are to vertices")
  const caption = document.createElement("caption")
  caption.className = "steptrace__dp-caption"
  caption.textContent = "Directed adjacency matrix. Rows are from and columns are to vertices"
  matrix.append(caption)
  const matrixHead = document.createElement("thead")
  const matrixHeader = document.createElement("tr")
  const corner = document.createElement("th")
  corner.className = "steptrace__dp-corner"
  corner.setAttribute("scope", "col")
  corner.textContent = "from / to"
  matrixHeader.append(corner)
  for (const vertex of VERTICES) {
    const heading = document.createElement("th")
    heading.textContent = vertex
    heading.setAttribute("scope", "col")
    matrixHeader.append(heading)
  }
  matrixHead.append(matrixHeader)
  matrix.append(matrixHead)
  const matrixBody = document.createElement("tbody")
  const matrixCells = new Map<string, HTMLElement>()
  for (const from of VERTICES) {
    const row = document.createElement("tr")
    const heading = document.createElement("th")
    heading.textContent = from
    heading.setAttribute("scope", "row")
    row.append(heading)
    for (const to of VERTICES) {
      const cell = el("td", "steptrace__graph-rep-matrix-cell")
      cell.setAttribute("aria-label", `edge ${from} to ${to}`)
      const value = el("span", "steptrace__dp-value")
      value.dataset.motionItem = ""
      cell.append(value)
      row.append(cell)
      matrixCells.set(edgeKey(from, to), cell)
    }
    matrixBody.append(row)
  }
  matrix.append(matrixBody)
  matrixWrap.append(matrix)
  matrixPanel.append(matrixWrap)

  const edgeCapacity = VERTICES.length * (VERTICES.length - 1)
  const edgeList = createIndexedBoard(edgePanel, edgeCapacity, "Ordered edge list")
  edgeList.element.classList.add("steptrace__graph-rep-edge-list-body")
  lists.append(listPanel, edgePanel)
  storage.append(matrixPanel, lists)
  shell.stage.append(topology, storage)
  shell.legend(
    [{ label: "Changed Edge", mark: "graph-rep-changed", shape: "line" }],
    "Graph representation state legend",
  )

  const from = shell.select("From vertex", "From", VERTICES, "0")
  const to = shell.select("To vertex", "To", VERTICES, "3")
  from.classList.add("steptrace__graph-rep-select")
  to.classList.add("steptrace__graph-rep-select")
  const add = shell.button("Add edge", true)
  const remove = shell.button("Remove edge")
  const reset = shell.button("Reset")
  reset.classList.add("steptrace__graph-rep-reset")
  shell.controls.append(from, to, add, remove, reset)

  function hasEdge(source: string, target: string) {
    return edges.some((edge) => edge.from === source && edge.to === target)
  }

  const matrixMotion = createItemMotion(matrix)

  function write(target: HTMLElement, text: string) {
    if (target.textContent === text) return
    const first = target.textContent !== ""
    target.textContent = text
    if (first) matrixMotion.enter(target)
  }

  function paint() {
    const graph = normalizeGraph({
      directed: true,
      start: "0",
      nodes: VERTICES.map((id) => ({ id, ...positionOf(id) })),
      edges,
    })
    const neighbors = adjacency(graph)
    const present = new Set(edges.map((edge) => edgeKey(edge.from, edge.to)))

    view.render(
      VERTICES.map((vertex) => ({
        key: vertex,
        ...positionOf(vertex),
        label: vertex,
        ariaLabel: `vertex ${vertex}`,
      })),
      edges.map((edge) => {
        const key = edgeKey(edge.from, edge.to)
        return {
          key,
          from: edge.from,
          to: edge.to,
          data: { changed: changedEdge === key ? "1" : "0" },
        }
      }),
    )
    for (const line of svg.querySelectorAll(".steptrace__graph-rep-edge"))
      line.setAttribute("marker-end", `url(#${markerId})`)
    list.paint(
      VERTICES.map((vertex) => {
        const text = neighbors[vertex].length ? neighbors[vertex].join(", ") : "∅"
        return {
          value: text,
          key: `${vertex}:${text}`,
          label: vertex,
          state: changedEdge?.startsWith(`${vertex}|`) ? "changed" : "",
          ariaLabel: `vertex ${vertex}, neighbors ${
            neighbors[vertex].length ? neighbors[vertex].join(", ") : "none"
          }`,
        }
      }),
    )
    for (const fromVertex of VERTICES) {
      for (const toVertex of VERTICES) {
        const key = edgeKey(fromVertex, toVertex)
        const cell = matrixCells.get(key)!
        write(cell.children[0] as HTMLElement, present.has(key) ? "1" : "0")
        cell.dataset.value = present.has(key) ? "1" : "0"
        cell.dataset.changed = changedEdge === key ? "1" : "0"
      }
    }
    edgeList.paint(
      Array.from({ length: edgeCapacity }, (_, index) => {
        const edge = edges[index]
        if (!edge) return { value: null, ariaLabel: `edge slot ${index}, empty` }
        const key = edgeKey(edge.from, edge.to)
        return {
          value: `${edge.from} → ${edge.to}`,
          key,
          state: changedEdge === key ? "changed" : "",
          ariaLabel: `edge slot ${index}, ${edge.from} to ${edge.to}`,
        }
      }),
    )
    shell.setCounter(String(edges.length), " edges")
  }

  function flash(key: string) {
    changedEdge = key
    paint()
    if (changeTimer) clearTimeout(changeTimer)
    if (shell.reducedMotion()) {
      changedEdge = null
      paint()
      return
    }
    changeTimer = setTimeout(() => {
      changedEdge = null
      paint()
      changeTimer = null
    }, CHANGE_MS)
  }

  function addEdge() {
    const source = from.value
    const target = to.value
    if (!source || !target) {
      shell.status.textContent = "Choose From and To vertices."
      return
    }
    if (source === target) {
      shell.status.textContent = "Self-edges are not stored."
      return
    }
    if (hasEdge(source, target)) {
      shell.status.textContent = `Edge ${source} → ${target} already exists.`
      return
    }
    edges.push({ from: source, to: target })
    shell.status.textContent = `Added ${source} → ${target}.`
    flash(edgeKey(source, target))
  }

  function removeEdge() {
    const source = from.value
    const target = to.value
    if (!source || !target) {
      shell.status.textContent = "Choose From and To vertices."
      return
    }
    const index = edges.findIndex((edge) => edge.from === source && edge.to === target)
    if (source === target || index < 0) {
      shell.status.textContent = `Edge ${source} → ${target} does not exist.`
      return
    }
    edges.splice(index, 1)
    shell.status.textContent = `Removed ${source} → ${target}.`
    flash(edgeKey(source, target))
  }

  function resetGraph() {
    edges.splice(
      0,
      edges.length,
      ...INITIAL_EDGES.map(([source, target]) => ({ from: source, to: target })),
    )
    changedEdge = null
    if (changeTimer) clearTimeout(changeTimer)
    changeTimer = null
    paint()
    shell.status.textContent = "Graph reset."
  }

  shell.listen(add, "click", addEdge)
  shell.listen(remove, "click", removeEdge)
  shell.listen(reset, "click", resetGraph)
  paint()
  shell.status.textContent = "Add or remove an edge to inspect each representation."
  const syncView = () => {
    const box = svg.getBoundingClientRect()
    const width = Math.round(box.width)
    const height = Math.round(box.height)
    if (width <= 0 || height <= 0 || (width === viewWidth && height === viewHeight)) return
    viewWidth = width
    viewHeight = height
    svg.setAttribute("viewBox", `0 0 ${viewWidth} ${viewHeight}`)
    paint()
  }
  const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(syncView)
  syncView()
  observer?.observe(topology)

  const handle = shell.finish()
  return {
    destroy() {
      if (changeTimer) clearTimeout(changeTimer)
      observer?.disconnect()
      view.destroy()
      handle.destroy()
    },
  }
}
