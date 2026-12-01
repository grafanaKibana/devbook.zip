import { GRAPH_NODE_RADIUS_PX, NODE_META_OFFSET_PX } from "../graph-node"
import { el, setRailLabel } from "../render"
import type { MountHandle } from "../types"
import {
  createIndexedBoard,
  createStepPlayer,
  createStructureShell,
  onEnter,
} from "./interactive-structure"
import { createTreeView, type TreeViewEdge, type TreeViewNode } from "./tree-view"

export interface HeapConfig {
  values: number[]
}

export interface HeapVariantConfig {}

export interface FibonacciHeapConfig {
  values: number[]
}

const SVG_NS = "http://www.w3.org/2000/svg"

const HEAP_MAX_KEYS = 31
const FIBONACCI_MAX_KEYS = 20
const HEAP_LEVELS = 5
const FOREST_LEVELS = 4
const STAGE_FALLBACK_WIDTH = 640
const STAGE_FALLBACK_HEIGHT = 260
const STAGE_PAD_X = 24
const HEAP_PAD_Y = 22
const FOREST_PAD_TOP = 40
const FOREST_PAD_BOTTOM = 34

interface HeapSceneNode extends TreeViewNode {
  meta?: string
  metaSide?: -1 | 0 | 1
  rootLabel?: string
  marked?: boolean
}

interface HeapScene {
  nodes: HeapSceneNode[]
  edges: TreeViewEdge[]
}

type HeapSceneLayout = (width: number, height: number) => HeapScene

function svgEl(tag: string, className: string) {
  const node = document.createElementNS(SVG_NS, tag)
  node.setAttribute("class", className)
  return node
}

// Slots sit at fixed positions for the 31-key capacity, so a sift swap moves
// two keys between two slots and an insert never shifts the rest of the tree.
function heapSlot(index: number, width: number, height: number) {
  const depth = Math.floor(Math.log2(index + 1))
  const offset = index - (2 ** depth - 1)
  const row = (height - 2 * HEAP_PAD_Y) / (HEAP_LEVELS - 1)
  return {
    x: STAGE_PAD_X + ((width - 2 * STAGE_PAD_X) * (2 * offset + 1)) / 2 ** (depth + 1),
    y: HEAP_PAD_Y + depth * row,
  }
}

// The tree area keeps one size from mount, so each scene is laid out in the
// measured pixel frame and only node positions change between operations.
function createHeapCanvas(target: HTMLElement, reducedMotion: () => boolean) {
  const svg = svgEl("svg", "steptrace__heap-svg") as SVGSVGElement
  svg.setAttribute("role", "img")
  const empty = el("div", "steptrace__heap-empty")
  target.append(svg, empty)
  const view = createTreeView(svg, {
    nodeClass: "steptrace__heap-node",
    edgeClass: "steptrace__heap-edge",
    reducedMotion,
    build({ group }) {
      const meta = svgEl("text", "steptrace__node-meta steptrace__heap-node-meta")
      const rootLabel = svgEl("text", "steptrace__node-meta steptrace__heap-root-label")
      rootLabel.setAttribute("text-anchor", "middle")
      rootLabel.setAttribute("y", String(-NODE_META_OFFSET_PX))
      const mark = svgEl("circle", "steptrace__heap-mark")
      mark.setAttribute("cx", "9")
      mark.setAttribute("cy", "-9")
      mark.setAttribute("r", "5")
      group.append(meta, rootLabel, mark)
    },
    update({ group }, node) {
      const scene = node as HeapSceneNode
      const meta = group.querySelector<SVGTextElement>(".steptrace__heap-node-meta")!
      const rootLabel = group.querySelector<SVGTextElement>(".steptrace__heap-root-label")!
      const mark = group.querySelector<SVGCircleElement>(".steptrace__heap-mark")!
      meta.dataset.visible = scene.meta ? "1" : "0"
      if (scene.meta) meta.textContent = scene.meta
      const side = scene.metaSide ?? 0
      meta.setAttribute("x", String(side * NODE_META_OFFSET_PX))
      meta.setAttribute("y", String(side ? 0 : NODE_META_OFFSET_PX))
      meta.setAttribute("text-anchor", side > 0 ? "start" : side < 0 ? "end" : "middle")
      meta.setAttribute("dominant-baseline", side ? "text-after-edge" : "hanging")
      rootLabel.dataset.visible = scene.rootLabel ? "1" : "0"
      if (scene.rootLabel) rootLabel.textContent = scene.rootLabel
      mark.dataset.visible = scene.marked ? "1" : "0"
    },
  })
  let layout: HeapSceneLayout | null = null
  let measured = { width: -1, height: -1 }

  function draw() {
    if (!layout) return
    const box = svg.getBoundingClientRect?.()
    measured = { width: box?.width ?? 0, height: box?.height ?? 0 }
    const width = Math.round(measured.width) || STAGE_FALLBACK_WIDTH
    const height = Math.round(measured.height) || STAGE_FALLBACK_HEIGHT
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`)
    const { nodes, edges } = layout(width, height)
    empty.hidden = nodes.length > 0
    view.render(nodes, edges)
  }

  const observer =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          const box = svg.getBoundingClientRect()
          if (box.width !== measured.width || box.height !== measured.height) draw()
        })
  observer?.observe(svg)

  return {
    render(next: HeapSceneLayout, ariaLabel: string, emptyLabel: string) {
      layout = next
      svg.setAttribute("aria-label", ariaLabel)
      empty.textContent = emptyLabel
      draw()
    },
    destroy() {
      observer?.disconnect()
      view.destroy()
    },
  }
}

interface HeapKey {
  id: string
  value: number
}

interface HeapSnapshot {
  keys: HeapKey[]
  path: number[]
  settled: number | null
}

export function mountHeap(root: HTMLElement, config: HeapConfig): MountHandle {
  const shell = createStructureShell(
    root,
    "heap",
    "heap",
    "Interactive binary min-heap",
    "heap-selection",
    "steptrace__heap-structure",
  )
  let nextId = 0
  const keyed = (value: number): HeapKey => ({ id: `h${nextId++}`, value })
  const keys = config.values.map(keyed)
  const player = createStepPlayer(shell.reducedMotion)

  const treeLabel = el("div", "steptrace__rail-label")
  treeLabel.textContent = "Min-heap tree"
  const tree = el("div", "steptrace__heap-structure-tree")
  const arrayLabel = el("div", "steptrace__rail-label steptrace__heap-array-label")
  arrayLabel.textContent = "Backing array"
  const arrayWrap = el("div", "steptrace__heap-array")
  shell.stage.append(treeLabel, tree, arrayLabel, arrayWrap)
  const canvas = createHeapCanvas(tree, shell.reducedMotion)
  const board = createIndexedBoard(arrayWrap, keys.length, "Binary heap backing array")
  shell.legend(
    [
      { label: "Sift Path", mark: "heap-compare" },
      { label: "Settled Key", mark: "heap-linked" },
    ],
    "Heap state legend",
  )

  const input = shell.input("Value to insert", "Value", 8)
  input.type = "number"
  input.step = "1"
  const insert = shell.button("Insert", true)
  const extract = shell.button("Extract min")
  const reset = shell.button("Reset")
  shell.controls.append(input, insert, extract, reset)

  const snapshot = (path: readonly number[], settled: number | null = null): HeapSnapshot => ({
    keys: [...keys],
    path: [...path],
    settled,
  })

  function draw({ keys: shown, path, settled }: HeapSnapshot) {
    board.paint(
      shown.map(({ id, value }, index) => ({
        key: id,
        value: String(value),
        active: path.includes(index),
        changed: index === settled,
        ariaLabel: `heap index ${index}, value ${value}`,
      })),
    )
    const pathChildren = new Set(
      path.slice(1).map((index, offset) => Math.max(path[offset], index)),
    )
    canvas.render(
      (width, height) => ({
        nodes: shown.map(({ id, value }, index) => ({
          key: id,
          ...heapSlot(index, width, height),
          label: String(value),
          ariaLabel: `Heap index ${index}, value ${value}`,
          data: {
            state: index === settled ? "settled" : path.includes(index) ? "compare" : "neutral",
          },
        })),
        edges: shown.slice(1).map(({ id }, offset) => {
          const child = offset + 1
          return {
            key: `slot-${child}`,
            from: shown[(child - 1) >> 1].id,
            to: id,
            data: { path: pathChildren.has(child) ? "1" : "0" },
          }
        }),
      }),
      `Binary min-heap tree with ${shown.length} values`,
      "empty heap",
    )
  }

  function play(snapshots: readonly HeapSnapshot[], message: string) {
    shell.setCounter(String(keys.length), keys.length === 1 ? " value" : " values")
    shell.status.textContent = message
    extract.disabled = keys.length === 0
    player.play(snapshots.map((shown) => () => draw(shown)))
  }

  function onInsert() {
    const raw = input.value.trim()
    const value = raw === "" ? Math.floor(Math.random() * 90) + 10 : Number(raw)
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      shell.status.textContent = "Value must be a finite integer."
      return
    }
    if (keys.length >= HEAP_MAX_KEYS) {
      shell.status.textContent = `The heap is capped at ${HEAP_MAX_KEYS} keys.`
      return
    }

    keys.push(keyed(value))
    let child = keys.length - 1
    const path = [child]
    const snapshots = [snapshot(path)]
    let swaps = 0
    while (child > 0) {
      const parent = Math.floor((child - 1) / 2)
      path.push(parent)
      if (keys[parent].value <= keys[child].value) break
      ;[keys[parent], keys[child]] = [keys[child], keys[parent]]
      child = parent
      swaps++
      snapshots.push(snapshot(path))
    }
    snapshots.push(snapshot(path, child))
    input.value = ""
    play(
      snapshots,
      `Inserted ${value}. Sift-up path ${path.join(" → ")}${
        swaps ? ` with ${swaps} swap${swaps === 1 ? "" : "s"}` : " already satisfied heap order"
      }.`,
    )
  }

  function onExtract() {
    if (!keys.length) return
    const minimum = keys[0].value
    const last = keys.pop()
    const path: number[] = []
    const snapshots: HeapSnapshot[] = []
    let settled: number | null = null
    let swaps = 0
    if (keys.length && last) {
      keys[0] = last
      let parent = 0
      path.push(parent)
      snapshots.push(snapshot(path))
      while (true) {
        const left = parent * 2 + 1
        if (left >= keys.length) break
        const right = left + 1
        const child = right < keys.length && keys[right].value < keys[left].value ? right : left
        path.push(child)
        if (keys[parent].value <= keys[child].value) break
        ;[keys[parent], keys[child]] = [keys[child], keys[parent]]
        parent = child
        swaps++
        snapshots.push(snapshot(path))
      }
      settled = parent
    }
    snapshots.push(snapshot(path, settled))
    play(
      snapshots,
      `Extracted minimum ${minimum}${
        path.length
          ? `. Sift-down path ${path.join(" → ")} with ${swaps} swap${swaps === 1 ? "" : "s"}`
          : ". Heap is now empty"
      }.`,
    )
  }

  function onReset() {
    keys.splice(0, keys.length, ...config.values.map(keyed))
    input.value = ""
    play([snapshot([])], "Reset the heap to its initial state.")
  }

  shell.listen(insert, "click", onInsert)
  shell.listen(extract, "click", onExtract)
  shell.listen(reset, "click", onReset)
  onEnter(shell, input, onInsert)
  play([snapshot([])], "Insert a finite integer, or extract the root and repair heap order.")
  const handle = shell.finish()
  return {
    destroy() {
      player.destroy()
      canvas.destroy()
      handle.destroy()
    },
  }
}

interface ForestNode {
  id: string
  key: number
  children: ForestNode[]
  marked?: boolean
  npl?: number
}

function freezeForest(node: ForestNode): ForestNode {
  return {
    id: node.id,
    key: node.key,
    marked: node.marked,
    npl: node.npl,
    children: node.children.map(freezeForest),
  }
}

interface ForestPaint {
  active?: ReadonlySet<string>
  settled?: ReadonlySet<string>
  meta?: (node: ForestNode) => string
  rootMeta?: ReadonlyMap<string, string>
}

// Leaf columns spread the forest over the measured width, and rows compress
// once a tree is deeper than the four levels the stage is sized for.
function forestScene(roots: readonly ForestNode[], options: ForestPaint): HeapSceneLayout {
  return (width, height) => {
    const spans = new Map<string, number>()
    let maxDepth = 0
    const measure = (node: ForestNode, depth: number): number => {
      maxDepth = Math.max(maxDepth, depth)
      const span = Math.max(
        1,
        node.children.reduce((sum, child) => sum + measure(child, depth + 1), 0),
      )
      spans.set(node.id, span)
      return span
    }
    const total = roots.reduce((sum, root) => sum + measure(root, 0), 0)
    const column = (width - 2 * STAGE_PAD_X) / Math.max(1, total)
    const row =
      (height - FOREST_PAD_TOP - FOREST_PAD_BOTTOM) / Math.max(FOREST_LEVELS - 1, maxDepth)
    const nodes: HeapSceneNode[] = []
    const edges: TreeViewEdge[] = []
    const place = (node: ForestNode, left: number, depth: number, parentX?: number) => {
      const span = spans.get(node.id) ?? 1
      const x = STAGE_PAD_X + (left + span / 2) * column
      nodes.push({
        key: node.id,
        x,
        y: FOREST_PAD_TOP + depth * row,
        label: String(node.key),
        ariaLabel: `Heap node ${node.key}${node.marked ? ", marked" : ""}${node.npl ? `, npl ${node.npl}` : ""}`,
        data: {
          state: options.settled?.has(node.id)
            ? "settled"
            : options.active?.has(node.id)
              ? "compare"
              : "neutral",
        },
        meta: options.meta?.(node) || undefined,
        // Metadata clears the edges like binary-tree metadata.
        metaSide: node.children.length ? (parentX != null && x < parentX ? -1 : 1) : 0,
        rootLabel: depth === 0 ? options.rootMeta?.get(node.id) : undefined,
        marked: node.marked,
      })
      let childLeft = left
      for (const child of node.children) {
        edges.push({
          key: `>${child.id}`,
          from: node.id,
          to: child.id,
          data: {
            path: options.active?.has(node.id) && options.active.has(child.id) ? "1" : "0",
          },
        })
        place(child, childLeft, depth + 1, x)
        childLeft += spans.get(child.id) ?? 1
      }
    }
    let left = 0
    for (const root of roots) {
      place(root, left, 0)
      left += spans.get(root.id) ?? 1
    }
    return { nodes, edges }
  }
}

const SUBSCRIPT = "₀₁₂₃₄₅₆₇₈₉"
const orderLabel = (order: number) => `B${SUBSCRIPT[order]}`
const treeSize = (node: ForestNode): number =>
  1 + node.children.reduce((sum, child) => sum + treeSize(child), 0)
const treeOrder = (node: ForestNode) => node.children.length
const forestSize = (forest: readonly ForestNode[]) =>
  forest.reduce((sum, tree) => sum + treeSize(tree), 0)

function binomialTree(key: number, ...children: ForestNode[]): ForestNode {
  return { id: `n${key}`, key, children }
}

function linkBinomial(a: ForestNode, b: ForestNode): ForestNode {
  const [root, child] = a.key <= b.key ? [a, b] : [b, a]
  return { ...root, children: [child, ...root.children] }
}

interface MeldPhase {
  roots: Array<{ tree: ForestNode; label: string }>
  active: Set<string>
  settled?: Set<string>
  slots: Array<{ trees: ForestNode[]; active?: boolean; changed?: boolean }>
  message: string
}

// Binary addition over tree orders: each phase is one link, and the meld
// ends once no order holds two trees.
function binomialMeldPhases(first: ForestNode[], second: ForestNode[]): MeldPhase[] {
  const orders = 1 + Math.max(...[...first, ...second].map(treeOrder)) + 1
  const byOrder = (forest: ForestNode[]) =>
    Array.from({ length: orders }, (_, order) => forest.find((tree) => treeOrder(tree) === order))
  const a = byOrder(first)
  const b = byOrder(second)
  const result: Array<ForestNode | undefined> = []
  let carry: ForestNode | undefined
  const phases: MeldPhase[] = []
  const snapshot = (order: number, pair: ForestNode[], message: string) => {
    const pending = (forest: Array<ForestNode | undefined>, name: string) =>
      forest.flatMap((tree, index) =>
        tree && index >= order ? [{ tree, label: `${name} ${orderLabel(index)}` }] : [],
      )
    phases.push({
      roots: [
        ...result.flatMap((tree, index) =>
          tree ? [{ tree, label: `result ${orderLabel(index)}` }] : [],
        ),
        ...(carry ? [{ tree: carry, label: `carry ${orderLabel(treeOrder(carry))}` }] : []),
        ...pending(a, "A"),
        ...pending(b, "B"),
      ],
      active: new Set(pair.map((tree) => tree.id)),
      settled: carry ? new Set([carry.id]) : undefined,
      slots: Array.from({ length: orders }, (_, index) => {
        const trees = [
          result[index],
          index >= order ? a[index] : undefined,
          index >= order ? b[index] : undefined,
          carry && treeOrder(carry) === index ? carry : undefined,
        ].filter((tree): tree is ForestNode => tree != null)
        return { trees, active: index === order && pair.length > 0 }
      }),
      message,
    })
  }
  let message = `Meld a ${forestSize(first)}-value queue with a ${forestSize(second)}-value queue. Equal orders link and carry right.`
  for (let order = 0; order < orders; order++) {
    const present = [a[order], b[order], carry].filter((tree): tree is ForestNode => tree != null)
    if (present.length < 2) {
      result[order] = present[0]
      carry = undefined
      continue
    }
    const [left, right] = present
    snapshot(order, [left, right], message)
    const linked = linkBinomial(left, right)
    const [winner, loser] = left.key <= right.key ? [left, right] : [right, left]
    result[order] = present[2]
    a[order] = undefined
    b[order] = undefined
    carry = linked
    message =
      present.length === 3
        ? `Three ${orderLabel(order)} trees: ${present[2].key} stays in slot ${orderLabel(order)}, and ${winner.key} + ${loser.key} link into a ${orderLabel(order + 1)} carry rooted at ${winner.key}.`
        : `${orderLabel(order)} + ${orderLabel(order)}: ${winner.key} < ${loser.key}, so ${winner.key} roots a ${orderLabel(order + 1)} carry.`
  }
  carry = undefined
  const shape = result.flatMap((tree, index) => (tree ? [orderLabel(index)] : [])).join(" + ")
  snapshot(orders, [], `${message} The melded queue is ${shape}.`)
  const final = phases[phases.length - 1]
  final.settled = new Set(result.flatMap((tree) => (tree ? [tree.id] : [])))
  final.slots = final.slots.map((slot, index) => ({ ...slot, changed: result[index] != null }))
  return phases
}

export function mountBinomialQueue(root: HTMLElement, _config: HeapVariantConfig): MountHandle {
  const shell = createStructureShell(
    root,
    "binomial-queue",
    "binomial queue",
    "Interactive binomial queue meld",
    "heap-selection",
    "steptrace__heap-structure steptrace__heap-variant",
  )
  const first = [
    binomialTree(9),
    binomialTree(4, binomialTree(12)),
    binomialTree(1, binomialTree(3, binomialTree(8)), binomialTree(10)),
  ]
  const second = [
    binomialTree(5),
    binomialTree(2, binomialTree(7, binomialTree(14)), binomialTree(13)),
  ]
  const phases = binomialMeldPhases(first, second)
  const total = forestSize([...first, ...second])

  const forestSizes = `${forestSize(first)} + ${forestSize(second)} values`
  const treeLabel = el("div", "steptrace__rail-label")
  const tree = el("div", "steptrace__heap-structure-tree")
  const slotLabel = el("div", "steptrace__rail-label steptrace__heap-array-label")
  setRailLabel(slotLabel, "Forest slots", "binary carry")
  const slotWrap = el("div", "steptrace__heap-array")
  const slots = createIndexedBoard(
    slotWrap,
    phases[0].slots.length,
    "Binomial forest slots by order",
  )
  shell.stage.append(treeLabel, tree, slotLabel, slotWrap)
  const canvas = createHeapCanvas(tree, shell.reducedMotion)
  shell.legend(
    [
      { label: "Linking Trees", mark: "heap-compare" },
      { label: "Linked Root", mark: "heap-linked" },
    ],
    "Binomial queue state legend",
  )
  const meld = shell.button("Meld", true)
  const reset = shell.button("Reset")
  shell.controls.append(meld, reset)

  let phase = 0

  function paint(message = "") {
    const current = phases[phase]
    const last = phase === phases.length - 1
    if (last) setRailLabel(treeLabel, "Melded queue", `${total} values`)
    else setRailLabel(treeLabel, "Two forests", forestSizes)
    canvas.render(
      forestScene(
        current.roots.map(({ tree }) => tree),
        {
          active: current.active,
          settled: current.settled,
          rootMeta: new Map(current.roots.map(({ tree, label }) => [tree.id, label])),
        },
      ),
      last
        ? `Melded binomial queue with ${current.roots.length} trees holding ${total} values`
        : `Binomial forests during the meld, ${current.roots.length} roots`,
      "empty forest",
    )
    slots.paint(
      current.slots.map((slot, order) => ({
        key: slot.trees.map((entry) => entry.id).join("+") || undefined,
        value: slot.trees.length ? slot.trees.map((entry) => entry.key).join(" + ") : null,
        label: orderLabel(order),
        active: slot.active,
        changed: slot.changed,
        ariaLabel: slot.trees.length
          ? `order ${order} holds trees rooted at ${slot.trees.map((entry) => entry.key).join(", ")}`
          : `order ${order} empty`,
      })),
    )
    shell.setCounter(String(current.roots.length), current.roots.length === 1 ? " root" : " roots")
    shell.status.textContent = message || current.message
    meld.textContent = phase === 0 ? "Meld" : last ? "Melded" : "Continue carry"
    meld.disabled = last
  }

  shell.listen(meld, "click", () => {
    phase++
    paint()
  })
  shell.listen(reset, "click", () => {
    phase = 0
    paint("Reset to the two unmelded forests.")
  })
  paint()
  const handle = shell.finish()
  return {
    destroy() {
      canvas.destroy()
      handle.destroy()
    },
  }
}

interface FibonacciNode extends ForestNode {
  parent: FibonacciNode | null
  children: FibonacciNode[]
}

export function mountFibonacciHeap(root: HTMLElement, config: FibonacciHeapConfig): MountHandle {
  const shell = createStructureShell(
    root,
    "fibonacci-heap",
    "fibonacci heap",
    "Interactive Fibonacci heap",
    "heap-selection",
    "steptrace__heap-structure steptrace__heap-variant",
  )
  const treeLabel = el("div", "steptrace__rail-label")
  treeLabel.textContent = "Lazy forest"
  const tree = el("div", "steptrace__heap-structure-tree")
  const rootsLabel = el("div", "steptrace__rail-label steptrace__heap-array-label")
  rootsLabel.textContent = "Root list"
  const rootWrap = el("div", "steptrace__heap-array")
  const board = createIndexedBoard(rootWrap, 0, "Fibonacci heap root list")
  shell.stage.append(treeLabel, tree, rootsLabel, rootWrap)
  const canvas = createHeapCanvas(tree, shell.reducedMotion)
  shell.legend(
    [
      { label: "Linked or Cut", mark: "heap-compare" },
      { label: "Minimum Root", mark: "heap-restructured" },
      { label: "Marked Node", mark: "heap-marked" },
    ],
    "Fibonacci heap state legend",
  )

  const insertInput = shell.input("Value to insert", "Value", 8)
  insertInput.type = "number"
  const insert = shell.button("Insert", true)
  const extract = shell.button("Extract min")
  const currentInput = shell.input("Current key", "Current", 8)
  currentInput.type = "number"
  const newInput = shell.input("Decreased key", "New key", 8)
  newInput.type = "number"
  const decrease = shell.button("Decrease key")
  const reset = shell.button("Reset")
  shell.controls.append(insertInput, insert, extract, currentInput, newInput, decrease, reset)

  const player = createStepPlayer(shell.reducedMotion)
  let nextId = 0
  let roots: FibonacciNode[] = []
  let active = new Set<string>()
  let settled = new Set<string>()
  let operationCuts = 0

  const allNodes = () => {
    const found: FibonacciNode[] = []
    const visit = (node: FibonacciNode) => {
      found.push(node)
      node.children.forEach(visit)
    }
    roots.forEach(visit)
    return found
  }
  const minimum = () => roots.reduce((best, node) => (node.key < best.key ? node : best))

  function insertValue(key: number) {
    const node: FibonacciNode = {
      id: `f${nextId++}`,
      key,
      children: [],
      parent: null,
      marked: false,
    }
    roots.push(node)
    active = new Set([node.id])
    settled = new Set([minimum().id])
    return node
  }

  function link(child: FibonacciNode, parent: FibonacciNode) {
    child.parent = parent
    child.marked = false
    parent.children.push(child)
  }

  function consolidate(onLink: () => void) {
    const byDegree = new Map<number, FibonacciNode>()
    for (const start of roots) {
      let node = start
      let degree = node.children.length
      while (byDegree.has(degree)) {
        let other = byDegree.get(degree)!
        byDegree.delete(degree)
        if (other.key < node.key) [node, other] = [other, node]
        link(other, node)
        active.add(node.id)
        active.add(other.id)
        onLink()
        degree = node.children.length
      }
      byDegree.set(degree, node)
    }
    roots = [...byDegree.values()]
    roots.forEach((node) => {
      node.parent = null
      node.marked = false
    })
  }

  function cut(node: FibonacciNode, parent: FibonacciNode) {
    parent.children = parent.children.filter((child) => child !== node)
    node.parent = null
    node.marked = false
    roots.push(node)
    active.add(node.id)
    active.add(parent.id)
    operationCuts++
  }

  function cascadingCut(node: FibonacciNode) {
    const parent = node.parent
    if (!parent) return
    if (!node.marked) node.marked = true
    else {
      cut(node, parent)
      cascadingCut(parent)
    }
  }

  function drawForest(
    list: readonly ForestNode[],
    shownActive: ReadonlySet<string>,
    shownSettled: ReadonlySet<string>,
  ) {
    const size = (node: ForestNode): number =>
      1 + node.children.reduce((sum, child) => sum + size(child), 0)
    const values = list.reduce((sum, node) => sum + size(node), 0)
    canvas.render(
      forestScene(list, {
        active: shownActive,
        settled: shownSettled,
        meta: (node) => (node.marked ? "marked" : ""),
        rootMeta: new Map(list.map((node) => [node.id, `d${node.children.length}`])),
      }),
      `Fibonacci heap forest with ${values} values and ${list.length} roots`,
      "empty forest",
    )
    board.paint(
      list.map((node) => ({
        key: node.id,
        value: String(node.key),
        label: `d${node.children.length}`,
        active: shownActive.has(node.id),
        changed: shownSettled.has(node.id),
        ariaLabel: `root ${node.key}, degree ${node.children.length}${
          shownSettled.has(node.id) ? ", minimum" : ""
        }`,
      })),
    )
  }

  function paint(message = "") {
    drawForest(roots, active, settled)
    const count = allNodes().length
    shell.setCounter(String(count), count === 1 ? " value" : " values")
    shell.status.textContent =
      message ||
      "This forest was built by public inserts. Extract-min consolidates, decrease-key cuts."
    extract.disabled = roots.length === 0
    decrease.disabled = count === 0
  }

  function onInsert() {
    const raw = insertInput.value.trim()
    player.cancel()

    const value = raw === "" ? Math.floor(Math.random() * 90) + 10 : Number(raw)
    if (!Number.isInteger(value)) {
      shell.status.textContent = "Value must be a finite integer."
      return
    }
    if (allNodes().length >= FIBONACCI_MAX_KEYS) {
      shell.status.textContent = `The heap is capped at ${FIBONACCI_MAX_KEYS} keys.`
      return
    }
    insertValue(value)
    insertInput.value = ""
    paint(`Inserted ${value} as a new degree-0 root. No consolidation work is done yet.`)
  }

  function onExtract() {
    if (!roots.length) return
    active = new Set()
    settled = new Set()
    const min = minimum()
    roots = roots.filter((node) => node !== min)
    for (const child of min.children) {
      child.parent = null
      child.marked = false
      roots.push(child)
      active.add(child.id)
    }
    const steps: Array<() => void> = []
    const capture = () => {
      const list = roots.filter((node) => !node.parent).map(freezeForest)
      const shownActive = new Set(active)
      steps.push(() => drawForest(list, shownActive, new Set()))
    }
    capture()
    if (roots.length) {
      consolidate(capture)
      settled.add(minimum().id)
    }
    const message = `Extracted minimum ${min.key}. Promoted its children and consolidated equal degrees.${
      allNodes().some((node) => node.key === 41) && allNodes().some((node) => node.key === 52)
        ? " Next: decrease 41 to 5, then 52 to 4 to see a mark and cascading cut."
        : ""
    }`
    shell.status.textContent = message
    steps.push(() => paint(message))
    player.play(steps)
  }

  function onDecrease() {
    player.cancel()
    const current = Number(currentInput.value)
    const next = Number(newInput.value)
    const node = allNodes().find((candidate) => candidate.key === current)
    if (!Number.isInteger(current) || !Number.isInteger(next) || !node || next >= current) {
      shell.status.textContent =
        "Enter an existing current key and a smaller finite integer as the new key."
      return
    }
    active = new Set([node.id])
    settled = new Set()
    operationCuts = 0
    node.key = next
    const parent = node.parent
    let cutOccurred = false
    if (parent && node.key < parent.key) {
      cut(node, parent)
      cascadingCut(parent)
      cutOccurred = true
    }
    settled.add(minimum().id)
    currentInput.value = ""
    newInput.value = ""
    paint(
      `Decreased ${current} to ${next}${
        operationCuts > 1
          ? `. The cut removed a second child, so marked parent ${parent?.key} cascaded to the root list`
          : cutOccurred && parent?.marked
            ? `. The node was cut and parent ${parent.key} is now marked after its first child loss. Decrease 52 to 4 next to cascade`
            : cutOccurred
              ? ". Heap order broke, so the node was cut to the root list"
              : ""
      }.`,
    )
  }

  function onReset() {
    nextId = 0
    player.cancel()
    roots = []
    active = new Set()
    settled = new Set()
    operationCuts = 0
    config.values.forEach(insertValue)
    active.clear()
    settled = roots.length ? new Set([minimum().id]) : new Set()
    paint("Reset by replaying the configured values through public insert operations.")
  }

  shell.listen(insert, "click", onInsert)
  shell.listen(extract, "click", onExtract)
  shell.listen(decrease, "click", onDecrease)
  shell.listen(reset, "click", onReset)
  onEnter(shell, insertInput, onInsert)
  onReset()
  const handle = shell.finish()
  return {
    destroy() {
      player.destroy()
      canvas.destroy()
      handle.destroy()
    },
  }
}

interface BinaryHeapNode extends ForestNode {
  children: [BinaryHeapNode | undefined, BinaryHeapNode | undefined]
}

function npl(node: BinaryHeapNode | undefined): number {
  return node?.npl ?? 0
}

function canonicalMergeHeaps(): [BinaryHeapNode, BinaryHeapNode] {
  return [
    {
      id: "a2",
      key: 2,
      npl: 2,
      children: [
        { id: "a7", key: 7, npl: 1, children: [undefined, undefined] },
        { id: "a10", key: 10, npl: 1, children: [undefined, undefined] },
      ],
    },
    {
      id: "b3",
      key: 3,
      npl: 2,
      children: [
        { id: "b5", key: 5, npl: 1, children: [undefined, undefined] },
        { id: "b8", key: 8, npl: 1, children: [undefined, undefined] },
      ],
    },
  ]
}

function cloneBinary(node: BinaryHeapNode): BinaryHeapNode {
  return {
    ...node,
    children: [
      node.children[0] ? cloneBinary(node.children[0]) : undefined,
      node.children[1] ? cloneBinary(node.children[1]) : undefined,
    ],
  }
}

interface MergeStep {
  roots: BinaryHeapNode[]
  active: Set<string>
  swapped: Set<string>
}

interface MergeRun {
  result: BinaryHeapNode | undefined
  steps: MergeStep[]
  active: Set<string>
  swapped: Set<string>
}

// Merges copies of two heaps the way the recursive meld does, recording a scene
// per step: each root taken onto the right spine, then each child swap on the
// way back up. Pending subtrees stay beside the spine until they are taken.
function mergeBinaryHeaps(
  first: BinaryHeapNode | undefined,
  second: BinaryHeapNode | undefined,
  mode: "leftist" | "skew",
): MergeRun {
  let a = first && cloneBinary(first)
  let b = second && cloneBinary(second)
  const active = new Set<string>()
  const swapped = new Set<string>()
  const spine: BinaryHeapNode[] = []
  const steps: MergeStep[] = []
  const record = (pending: Array<BinaryHeapNode | undefined>) =>
    steps.push({
      roots: [spine[0], ...pending]
        .filter((node): node is BinaryHeapNode => Boolean(node))
        .map(cloneBinary),
      active: new Set(active),
      swapped: new Set(swapped),
    })
  record([a, b])
  while (a && b) {
    if (a.key > b.key) [a, b] = [b, a]
    active.add(a.id)
    active.add(b.id)
    const taken = a
    a = taken.children[1]
    taken.children[1] = undefined
    if (spine.length) spine.at(-1)!.children[1] = taken
    spine.push(taken)
    record([a, b])
  }
  const rest = a ?? b
  if (!spine.length) return { result: rest, steps, active, swapped }
  spine.at(-1)!.children[1] = rest
  for (let index = spine.length - 1; index >= 0; index--) {
    const node = spine[index]
    if (mode === "skew" || npl(node.children[0]) < npl(node.children[1])) {
      ;[node.children[0], node.children[1]] = [node.children[1], node.children[0]]
      swapped.add(node.id)
    }
    node.npl = npl(node.children[1]) + 1
    if (swapped.has(node.id)) record([])
  }
  record([])
  return { result: spine[0], steps, active, swapped }
}

function forestBinary(node: BinaryHeapNode): ForestNode {
  return {
    ...node,
    children: node.children.filter(Boolean).map((child) => forestBinary(child!)),
  }
}

function mountMergeHeap(root: HTMLElement, mode: "leftist" | "skew"): MountHandle {
  const label = mode === "leftist" ? "leftist heap" : "skew heap"
  const shell = createStructureShell(
    root,
    `${mode}-heap`,
    label,
    `Interactive ${label} meld`,
    "heap-selection",
    "steptrace__heap-structure steptrace__heap-variant steptrace__merge-heap",
  )
  const treeLabel = el("div", "steptrace__rail-label")
  setRailLabel(treeLabel, "Two heaps", "[2, 7, 10] + [3, 5, 8]")
  const tree = el("div", "steptrace__heap-structure-tree")
  const ruleLabel = el("div", "steptrace__heap-rule")
  ruleLabel.textContent =
    mode === "leftist"
      ? "Conditional swap, keep npl(left) ≥ npl(right)"
      : "Unconditional swap, every touched node"
  shell.stage.append(treeLabel, tree, ruleLabel)
  const canvas = createHeapCanvas(tree, shell.reducedMotion)
  shell.legend(
    [
      { label: "Merge Path", mark: "heap-compare" },
      { label: "Swapped Children", mark: "heap-restructured" },
    ],
    `${label} state legend`,
  )
  const input = shell.input("Value to insert", "Value", 8)
  input.type = "number"
  input.step = "1"
  const insert = shell.button("Insert")
  const merge = shell.button("Merge", true)
  const extract = shell.button("Extract min")
  const reset = shell.button("Reset")
  shell.controls.append(input, insert, merge, extract, reset)

  const MAX_NODES = 15
  let [first, second]: [BinaryHeapNode | undefined, BinaryHeapNode | undefined] =
    canonicalMergeHeaps()
  let merged = false
  let result: BinaryHeapNode | undefined
  let active = new Set<string>()
  let swapped = new Set<string>()
  let nextId = 0
  const player = createStepPlayer(shell.reducedMotion)

  const size = (node: BinaryHeapNode | undefined): number =>
    node ? 1 + size(node.children[0]) + size(node.children[1]) : 0

  function drawHeaps(
    heaps: Array<BinaryHeapNode | undefined>,
    rootMeta: ReadonlyMap<string, string>,
    shownActive: ReadonlySet<string>,
    shownSwapped: ReadonlySet<string>,
  ) {
    const roots = heaps.filter((heap): heap is BinaryHeapNode => Boolean(heap)).map(forestBinary)
    canvas.render(
      forestScene(roots, {
        active: shownActive,
        settled: shownSwapped,
        meta: mode === "leftist" ? (node) => `npl ${node.npl}` : undefined,
        rootMeta,
      }),
      `${label} ${merged ? "merged result" : "two input heaps"}`,
      "empty heap",
    )
    return roots.length
  }

  function paint(message = "") {
    player.cancel()
    const rootMeta = new Map<string, string>()
    if (!merged) {
      if (first) rootMeta.set(first.id, "heap A")
      if (second) rootMeta.set(second.id, "heap B")
    } else if (result) rootMeta.set(result.id, "merged")
    const count = drawHeaps(merged ? [result] : [first, second], rootMeta, active, swapped)
    shell.setCounter(String(count), count === 1 ? " heap" : " heaps")
    shell.status.textContent =
      message ||
      (mode === "leftist"
        ? "Merge follows the right spines and swaps only when the npl invariant requires it."
        : "Merge follows the right spines and swaps children at every touched node.")
    merge.disabled = merged
    extract.disabled = !(merged ? result : first)
  }

  // A meld replays its steps, then settles on the labelled final scene. A heap
  // that sits out the meld stays beside it, labelled, the whole time.
  function meld(run: MergeRun, beside: BinaryHeapNode | undefined, message: string) {
    active = run.active
    swapped = run.swapped
    shell.status.textContent = message
    const besideMeta = new Map(beside ? [[beside.id, "heap B"]] : [])
    player.play([
      ...run.steps.map(
        (step) => () => drawHeaps([...step.roots, beside], besideMeta, step.active, step.swapped),
      ),
      () => paint(message),
    ])
  }

  function swaps() {
    return mode === "leftist"
      ? `${swapped.size} conditional child swap${swapped.size === 1 ? "" : "s"}`
      : `${swapped.size} unconditional child swap${swapped.size === 1 ? "" : "s"}`
  }

  function onInsert() {
    const target = merged ? result : first
    if (size(target) + (merged ? 0 : size(second)) >= MAX_NODES) {
      paint(`The review heaps are capped at ${MAX_NODES} nodes.`)
      return
    }
    const raw = input.value.trim()
    const key = raw === "" ? Math.floor(Math.random() * 90) + 10 : Number(raw)
    if (!Number.isInteger(key)) {
      paint("Value must be an integer.")
      return
    }
    input.value = ""
    const single: BinaryHeapNode = {
      id: `n${++nextId}`,
      key,
      npl: 1,
      children: [undefined, undefined],
    }
    const run = mergeBinaryHeaps(target, single, mode)
    if (merged) result = run.result
    else first = run.result
    swapped = run.swapped
    meld(
      run,
      merged ? undefined : second,
      `Insert ${key}: merged a one-node heap into ${merged ? "the heap" : "heap A"} with ${swaps()}.`,
    )
  }
  shell.listen(insert, "click", onInsert)
  onEnter(shell, input, onInsert)
  shell.listen(merge, "click", () => {
    const run = mergeBinaryHeaps(first, second, mode)
    result = run.result
    merged = true
    swapped = run.swapped
    meld(run, undefined, `Merged along the right spines with ${swaps()}.`)
  })
  shell.listen(extract, "click", () => {
    const target = merged ? result : first
    if (!target) return
    const run = mergeBinaryHeaps(target.children[0], target.children[1], mode)
    if (merged) result = run.result
    else first = run.result
    swapped = run.swapped
    meld(
      run,
      merged ? undefined : second,
      `Extract min ${target.key}: merged its two subtrees with ${swaps()}.`,
    )
  })
  shell.listen(reset, "click", () => {
    ;[first, second] = canonicalMergeHeaps()
    merged = false
    result = undefined
    active = new Set()
    swapped = new Set()
    input.value = ""
    paint("Reset to the same two canonical min-heaps.")
  })
  paint()
  const handle = shell.finish()
  return {
    destroy() {
      player.destroy()
      canvas.destroy()
      handle.destroy()
    },
  }
}

export function mountLeftistHeap(root: HTMLElement, _config: HeapVariantConfig): MountHandle {
  return mountMergeHeap(root, "leftist")
}

export function mountSkewHeap(root: HTMLElement, _config: HeapVariantConfig): MountHandle {
  return mountMergeHeap(root, "skew")
}
