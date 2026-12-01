import {
  GRAPH_NODE_RADIUS_PX,
  observeFixedSvgNodes,
  setGraphNodeLabel,
  trimGraphEdge,
} from "../graph-node"
import { createPresence, setEdgePath } from "./interactive-structure"

const SVG_NS = "http://www.w3.org/2000/svg"

export interface TreeViewNode {
  key: string
  x: number
  y: number
  label: string
  ariaLabel: string
  data?: Record<string, string>
}

export interface TreeViewEdge {
  key: string
  from: string
  to: string
  data?: Record<string, string>
}

export interface TreeViewParts {
  group: SVGGElement
  circle: SVGCircleElement
  label: SVGTextElement
}

export interface TreeViewOptions {
  nodeClass: string
  targetGap?: number
  edgeClass: string
  reducedMotion: () => boolean
  build?: (parts: TreeViewParts) => void
  update?: (parts: TreeViewParts, node: TreeViewNode) => void
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, className: string) {
  const node = document.createElementNS(SVG_NS, tag)
  if (className) node.setAttribute("class", className)
  return node
}

const dataKeys = new WeakMap<SVGElement, string[]>()

function setData(element: SVGElement, data: Record<string, string> | undefined) {
  const next = Object.keys(data ?? {})
  for (const name of dataKeys.get(element) ?? []) {
    if (!next.includes(name)) delete element.dataset[name]
  }
  for (const [name, value] of Object.entries(data ?? {})) element.dataset[name] = value
  dataKeys.set(element, next)
}

// Keyed nodes and edges persist between renders, so a kept element moves to its
// new place, a new one fades in and a removed one fades out under the shared
// structure motion contract instead of the whole drawing being rebuilt.
export function createTreeView(svg: SVGSVGElement, options: TreeViewOptions) {
  const edgeLayer = svgEl("g", "steptrace__tree-view-edges")
  const nodeLayer = svgEl("g", "steptrace__tree-view-nodes")
  svg.append(edgeLayer, nodeLayer)
  const nodeViews = new Map<string, TreeViewParts>()
  const edgeViews = new Map<string, SVGPathElement>()
  const { enter, exit, destroy: clearPresence } = createPresence(options.reducedMotion)
  let geometry: { destroy(): void } | null = null

  function render(nodes: readonly TreeViewNode[], edges: readonly TreeViewEdge[]) {
    geometry?.destroy()
    const points = new Map(nodes.map((node) => [node.key, node]))

    const keptEdges = new Set<string>()
    const lines = edges.flatMap((edge) => {
      const from = points.get(edge.from)
      const to = points.get(edge.to)
      if (!from || !to) return []
      keptEdges.add(edge.key)
      let line = edgeViews.get(edge.key)
      if (!line) {
        line = svgEl("path", `steptrace__edge ${options.edgeClass}`)
        edgeLayer.append(line)
        edgeViews.set(edge.key, line)
        enter(line)
      }
      setData(line, edge.data)
      return [{ line, from, to }]
    })
    for (const [key, line] of edgeViews) {
      if (keptEdges.has(key)) continue
      edgeViews.delete(key)
      exit(line)
    }

    const fixed = nodes.map((node) => {
      let parts = nodeViews.get(node.key)
      if (!parts) {
        const group = svgEl("g", `steptrace__node ${options.nodeClass}`)
        const circle = svgEl("circle", "steptrace__ncirc")
        circle.setAttribute("r", String(GRAPH_NODE_RADIUS_PX))
        const label = svgEl("text", "steptrace__id")
        label.setAttribute("text-anchor", "middle")
        label.setAttribute("dominant-baseline", "central")
        group.append(circle, label)
        parts = { group, circle, label }
        options.build?.(parts)
        nodeLayer.append(group)
        nodeViews.set(node.key, parts)
        enter(group)
      }
      parts.group.dataset.key = node.key
      parts.group.setAttribute("aria-label", node.ariaLabel)
      setData(parts.group, node.data)
      setGraphNodeLabel(parts.label, node.label)
      options.update?.(parts, node)
      return { element: parts.group, point: { x: node.x, y: node.y } }
    })
    for (const [key, parts] of nodeViews) {
      if (points.has(key)) continue
      nodeViews.delete(key)
      exit(parts.group)
    }

    geometry = observeFixedSvgNodes(svg, fixed, (unitsPerCssPixel) => {
      const radius = GRAPH_NODE_RADIUS_PX * unitsPerCssPixel
      for (const { line, from, to } of lines) {
        const trimmed = trimGraphEdge(
          from,
          to,
          radius,
          radius + (options.targetGap ?? 0) * unitsPerCssPixel,
        )
        setEdgePath(line, trimmed.x1, trimmed.y1, trimmed.x2, trimmed.y2)
      }
    })
  }

  return {
    render,
    destroy() {
      geometry?.destroy()
      clearPresence()
    },
  }
}
