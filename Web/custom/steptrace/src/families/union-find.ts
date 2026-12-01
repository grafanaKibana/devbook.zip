import { GRAPH_EDGE_ARROW_GAP_PX, GRAPH_NODE_RADIUS_PX } from "../graph-node"
import { el } from "../render"
import type { MountHandle } from "../types"
import { createIndexedBoard, createStructureShell } from "./interactive-structure"
import { createTreeView } from "./tree-view"

export interface UnionFindConfig {
  size: number
}

const SVG_NS = "http://www.w3.org/2000/svg"
const WIDTH = 700
const HEIGHT = 208
const INSET = GRAPH_NODE_RADIUS_PX + 8
const ROOT_LABEL_Y = -(GRAPH_NODE_RADIUS_PX + 10)
const TOP = INSET - ROOT_LABEL_Y
let markerSerial = 0

function svgElement<K extends keyof SVGElementTagNameMap>(
  kind: K,
  attributes: Record<string, string | number> = {},
) {
  const node = document.createElementNS(SVG_NS, kind)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value))
  return node
}

export function mountUnionFind(root: HTMLElement, config: UnionFindConfig): MountHandle {
  const shell = createStructureShell(
    root,
    "union-find",
    "union-find",
    "Interactive disjoint-set forest with union by rank and path compression",
    "union-find",
    "steptrace__union-find",
  )
  const parent = Array.from({ length: config.size }, (_, index) => index)
  const rank = Array(config.size).fill(0)
  let highlighted = new Set<number>()
  let activeRoot: number | null = null
  let layoutWidth = WIDTH
  let layoutHeight = HEIGHT
  const levels = Math.floor(Math.log2(config.size)) + 1

  const forest = el("section", "steptrace__union-find-forest")
  forest.setAttribute("aria-label", "Disjoint-set parent forest")
  const svg = svgElement("svg", {
    class: "steptrace__union-find-svg",
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
    role: "img",
    "aria-label": "Each arrow points from an element to its parent. Roots point to themselves",
  })
  const markerId = `steptrace-union-find-arrow-${++markerSerial}`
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
    svgElement("path", { class: "steptrace__union-find-arrow", d: "M 0 0 L 6 3 L 0 6 Z" }),
  )
  const defs = svgElement("defs")
  defs.append(marker)
  svg.append(defs)
  forest.append(svg)
  const view = createTreeView(svg, {
    nodeClass: "steptrace__union-find-node",
    edgeClass: "steptrace__union-find-edge",
    targetGap: GRAPH_EDGE_ARROW_GAP_PX,
    reducedMotion: () => shell.reducedMotion(),
    build({ group }) {
      const rootLabel = svgElement("text", {
        class: "steptrace__node-meta steptrace__union-find-root-label",
        x: 0,
        y: ROOT_LABEL_Y,
        "text-anchor": "middle",
        "dominant-baseline": "central",
      })
      rootLabel.textContent = "root"
      group.append(rootLabel)
    },
    update({ group }, node) {
      group
        .querySelector(".steptrace__union-find-root-label")
        ?.toggleAttribute("hidden", node.data?.root !== "true")
    },
  })

  const parentLabel = el("div", "steptrace__rail-label steptrace__union-find-parent-label")
  parentLabel.textContent = "Parent array"
  const parentWrap = el("div", "steptrace__union-find-parent")
  const parentBoard = createIndexedBoard(parentWrap, config.size, "Parent index for each element")
  shell.stage.append(forest, parentLabel, parentWrap)
  const rootMark = el("span")
  rootMark.textContent = "R"
  shell.legend(
    [
      { label: "Find Path", mark: "union-find-path", shape: "line" },
      {
        label: "Representative",
        swatchClass: "steptrace__union-find-root-swatch",
        marker: rootMark,
      },
    ],
    "Union-find state legend",
  )

  const values = Array.from({ length: config.size }, (_, index) => String(index))
  const first = shell.select("First element", "Element A", values, "0")
  const second = shell.select("Second element", "Element B", values, "1")
  const union = shell.button("Union", true)
  const find = shell.button("Find A")
  const connected = shell.button("Connected?")
  const reset = shell.button("Reset")
  shell.controls.append(first, second, union, find, connected, reset)

  function rootOf(start: number) {
    let current = start
    while (parent[current] !== current) current = parent[current]
    return current
  }

  function findAndCompress(start: number) {
    const path = [start]
    let current = start
    while (parent[current] !== current) {
      current = parent[current]
      path.push(current)
    }
    for (const node of path) parent[node] = current
    return { root: current, path }
  }

  function layout() {
    const children = Array.from({ length: config.size }, () => [] as number[])
    const roots: number[] = []
    for (let index = 0; index < config.size; index++) {
      if (parent[index] === index) roots.push(index)
      else children[parent[index]].push(index)
    }
    const widths = Array(config.size).fill(1)
    const measure = (node: number): number => {
      widths[node] = Math.max(
        1,
        children[node].reduce((sum, child) => sum + measure(child), 0),
      )
      return widths[node]
    }
    const gap = 0.45
    const total = roots.reduce((sum, root) => sum + measure(root), 0) + gap * (roots.length - 1)
    const positions = Array.from({ length: config.size }, () => ({ x: 0, y: 0 }))
    const levelGap = levels > 1 ? (layoutHeight - TOP - INSET) / (levels - 1) : 0
    const place = (node: number, start: number, depth: number) => {
      positions[node] = {
        x: INSET + ((start + widths[node] / 2) / total) * (layoutWidth - 2 * INSET),
        y: TOP + depth * levelGap,
      }
      let cursor = start
      for (const child of children[node]) {
        place(child, cursor, depth + 1)
        cursor += widths[child]
      }
    }
    let cursor = 0
    for (const root of roots) {
      place(root, cursor, 0)
      cursor += widths[root] + gap
    }
    return { positions, roots }
  }

  function paint(message = "") {
    const { positions, roots } = layout()
    const selected = new Set([Number(first.value), Number(second.value)])
    view.render(
      positions.map((position, index) => ({
        key: String(index),
        x: position.x,
        y: position.y,
        label: String(index),
        ariaLabel: `element ${index}, parent ${parent[index]}, representative ${rootOf(index)}${
          parent[index] === index ? ", root" : ""
        }`,
        data: {
          root: String(parent[index] === index),
          active: String(highlighted.has(index)),
          selected: String(selected.has(index)),
          representative: String(activeRoot === index),
          set: String(rootOf(index)),
        },
      })),
      parent.flatMap((target, index) =>
        target === index
          ? []
          : [
              {
                key: String(index),
                from: String(index),
                to: String(target),
                data: { path: String(highlighted.has(index)) },
              },
            ],
      ),
    )
    for (const edge of svg.querySelectorAll(".steptrace__union-find-edge"))
      edge.setAttribute("marker-end", `url(#${markerId})`)
    parentBoard.paint(
      parent.map((value, index) => ({
        value: String(value),
        active: highlighted.has(index),
        changed: activeRoot === index,
        ariaLabel: `element ${index}, parent ${value}`,
      })),
    )
    shell.setCounter(String(roots.length), roots.length === 1 ? " set" : " sets")
    shell.status.textContent =
      message || "Union two elements, find A's representative, or compare their sets."
  }

  function selectedPair() {
    const a = Number(first.value)
    const b = Number(second.value)
    return Number.isInteger(a) && Number.isInteger(b) ? ([a, b] as const) : null
  }

  function onUnion() {
    const pair = selectedPair()
    if (!pair) return
    const [a, b] = pair
    const left = findAndCompress(a)
    const right = findAndCompress(b)
    highlighted = new Set([...left.path, ...right.path])
    if (left.root === right.root) {
      activeRoot = left.root
      paint(`${a} and ${b} already share root ${left.root}.`)
      return
    }
    let parentRoot = left.root
    let childRoot = right.root
    if (rank[parentRoot] < rank[childRoot]) [parentRoot, childRoot] = [childRoot, parentRoot]
    parent[childRoot] = parentRoot
    if (rank[parentRoot] === rank[childRoot]) rank[parentRoot]++
    highlighted.add(childRoot)
    highlighted.add(parentRoot)
    activeRoot = parentRoot
    paint(`Union(${a}, ${b}) linked root ${childRoot} under root ${parentRoot} by rank.`)
  }

  function onFind() {
    const a = Number(first.value)
    if (!Number.isInteger(a)) return
    const result = findAndCompress(a)
    highlighted = new Set(result.path)
    activeRoot = result.root
    paint(
      result.path.length > 1
        ? `Find(${a}) followed ${result.path.join(" → ")} and compressed the path to root ${result.root}.`
        : `Find(${a}) = ${result.root}. It is already a root.`,
    )
  }

  function onConnected() {
    const pair = selectedPair()
    if (!pair) return
    const [a, b] = pair
    const left = findAndCompress(a)
    const right = findAndCompress(b)
    highlighted = new Set([...left.path, ...right.path])
    activeRoot = left.root === right.root ? left.root : null
    paint(
      left.root === right.root
        ? `${a} and ${b} are connected through root ${left.root}.`
        : `${a} and ${b} are separate: roots ${left.root} and ${right.root}.`,
    )
  }

  function onReset() {
    parent.forEach((_, index) => (parent[index] = index))
    rank.fill(0)
    highlighted = new Set()
    activeRoot = null
    first.value = "0"
    second.value = "1"
    paint("Reset to singleton sets. Every element is its own root.")
  }

  shell.listen(union, "click", onUnion)
  shell.listen(find, "click", onFind)
  shell.listen(connected, "click", onConnected)
  shell.listen(reset, "click", onReset)
  shell.listen(first, "change", (() => paint()) as EventListener)
  shell.listen(second, "change", (() => paint()) as EventListener)
  paint()
  const syncWidth = () => {
    const box = svg.getBoundingClientRect()
    const width = Math.round(box.width)
    const height = Math.round(box.height)
    if (width <= 0 || height <= 0) return
    if (width === layoutWidth && height === layoutHeight) return
    layoutWidth = width
    layoutHeight = height
    svg.setAttribute("viewBox", `0 0 ${layoutWidth} ${layoutHeight}`)
    paint()
  }
  const observer =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => syncWidth())
  syncWidth()
  observer?.observe(forest)
  const handle = shell.finish()
  return {
    destroy() {
      observer?.disconnect()
      view.destroy()
      handle.destroy()
    },
  }
}
