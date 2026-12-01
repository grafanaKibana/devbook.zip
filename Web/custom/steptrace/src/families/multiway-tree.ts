import { GRAPH_NODE_SIZE_PX } from "../graph-node"
import type { MountHandle, StepTraceConfig } from "../types"
import { createPresence, createStructureShell, onEnter, setEdgePath } from "./interactive-structure"

export interface MultiwayTreeConfig {
  values: number[]
  value?: number
  range?: [number, number]
}

type TreeKind = "b-tree" | "b-plus-tree"

export interface MultiwayNode {
  id: string
  keys: number[]
  children: MultiwayNode[]
  next: MultiwayNode | null
}

export interface MultiwayTreeOperationState {
  path: Set<string>
  affected: Set<string>
  special: number | null
  found: Set<string>
  links: Set<string>
}

interface Split {
  separator: number
  right: MultiwayNode
}

const SVG_NS = "http://www.w3.org/2000/svg"
const VIEW_WIDTH = 620
const VIEW_HEIGHT = 272
const MAX_KEYS = 3
const MAX_VALUES = 18
const MAX_LEVELS = 4
const CELL_WIDTH = 32
const GLYPH_ADVANCE = 8
const NODE_HEIGHT = GRAPH_NODE_SIZE_PX
const NODE_RADIUS = 9
const MIN_GAP = 14
const CELL_INSET = 2
const ID_BLOCK = 22
const META_GAP = 4
const VIEW_PADDING = 28

const keyWidth = (key: number) => Math.max(CELL_WIDTH, String(key).length * GLYPH_ADVANCE + 8)

export function parseMultiwayTreeConfig(
  config: StepTraceConfig,
  algorithm: TreeKind,
  defaults: readonly number[],
  defaultValue: number,
  defaultRange?: [number, number],
): MultiwayTreeConfig {
  if (config.order != null && config.order !== 4)
    throw new Error(`steptrace: ${algorithm} supports fixed order 4.`)
  const values = Array.isArray(config.values) && config.values.length ? config.values : defaults
  if (
    values.some(
      (value) => typeof value !== "number" || !Number.isFinite(value) || !Number.isInteger(value),
    )
  )
    throw new Error(`steptrace: ${algorithm} requires finite integer values.`)
  if (new Set(values).size !== values.length)
    throw new Error(`steptrace: ${algorithm} requires unique values.`)
  if (values.length > MAX_VALUES)
    throw new Error(`steptrace: ${algorithm} supports at most ${MAX_VALUES} values.`)

  const value = config.value ?? defaultValue
  if (typeof value !== "number" || !Number.isFinite(value) || !Number.isInteger(value))
    throw new Error(`steptrace: ${algorithm} value must be a finite integer.`)

  const range = config.range ?? defaultRange
  if (
    range &&
    (range.length !== 2 ||
      range.some(
        (bound) => typeof bound !== "number" || !Number.isFinite(bound) || !Number.isInteger(bound),
      ))
  )
    throw new Error(`steptrace: ${algorithm} range must contain two finite integers.`)
  return {
    values: [...values] as number[],
    value,
    range: range ? ([...range] as [number, number]) : undefined,
  }
}

function svgEl(tag: string, className: string) {
  const node = document.createElementNS(SVG_NS, tag) as SVGElement
  if (className) node.setAttribute("class", className)
  return node
}

export function createMultiwayTreeOperationState(): MultiwayTreeOperationState {
  return {
    path: new Set(),
    affected: new Set(),
    special: null,
    found: new Set(),
    links: new Set(),
  }
}

function upperBound(keys: readonly number[], key: number) {
  let index = 0
  while (index < keys.length && key >= keys[index]) index++
  return index
}

function lowerBound(keys: readonly number[], key: number) {
  let index = 0
  while (index < keys.length && key > keys[index]) index++
  return index
}

export function createMultiwayTreeModel(kind: TreeKind, values: readonly number[]) {
  let nextId = 0
  const makeNode = (keys: number[] = [], children: MultiwayNode[] = []): MultiwayNode => ({
    id: `m${nextId++}`,
    keys,
    children,
    next: null,
  })
  let root = makeNode()

  const splitNode = (current: MultiwayNode, state: MultiwayTreeOperationState): Split => {
    const splitAt = 2
    const separator = current.keys[splitAt]
    const rightKeys =
      kind === "b-plus-tree" && current.children.length === 0
        ? current.keys.splice(splitAt)
        : current.keys.splice(splitAt + 1)
    const rightChildren = current.children.length === 0 ? [] : current.children.splice(splitAt + 1)
    if (kind !== "b-plus-tree" || current.children.length > 0) current.keys.pop()
    const right = makeNode(rightKeys, rightChildren)
    if (kind === "b-plus-tree" && current.children.length === 0) {
      right.next = current.next
      current.next = right
    }
    state.affected.add(current.id).add(right.id)
    state.special = separator
    return { separator, right }
  }

  const insertInto = (
    current: MultiwayNode,
    key: number,
    state: MultiwayTreeOperationState,
  ): Split | null => {
    state.path.add(current.id)
    if (current.children.length === 0) {
      const index = lowerBound(current.keys, key)
      if (current.keys[index] === key) return null
      current.keys.splice(index, 0, key)
      state.affected.add(current.id)
    } else {
      const childIndex =
        kind === "b-plus-tree" ? upperBound(current.keys, key) : lowerBound(current.keys, key)
      if (kind === "b-tree" && current.keys[childIndex] === key) return null
      const split = insertInto(current.children[childIndex], key, state)
      if (split) {
        current.keys.splice(childIndex, 0, split.separator)
        current.children.splice(childIndex + 1, 0, split.right)
        state.affected.add(current.id)
      }
    }
    return current.keys.length > MAX_KEYS ? splitNode(current, state) : null
  }

  const model = {
    get root() {
      return root
    },
    insert(key: number, state: MultiwayTreeOperationState) {
      if (model.keys().includes(key))
        return { changed: false, detail: `${key} already exists, so the tree did not change.` }
      if (model.keys().length >= MAX_VALUES)
        return {
          changed: false,
          detail: `The review tree is capped at ${MAX_VALUES} records.`,
        }
      const split = insertInto(root, key, state)
      if (split) {
        root = makeNode([split.separator], [root, split.right])
        state.affected.add(root.id)
      }
      return {
        changed: true,
        detail:
          state.special != null
            ? kind === "b-plus-tree"
              ? `Inserted ${key}. Copied separator ${state.special} into the parent and kept it in the right leaf.`
              : `Inserted ${key}. Promoted median ${state.special} into the parent.`
            : `Inserted ${key}. Every node remains within the order-4 limit.`,
      }
    },
    search(key: number, state: MultiwayTreeOperationState) {
      let current = root
      while (true) {
        state.path.add(current.id)
        const index =
          kind === "b-plus-tree" ? upperBound(current.keys, key) : lowerBound(current.keys, key)
        if (kind === "b-tree" && current.keys[index] === key) {
          state.found.add(`${current.id}:${key}`)
          return { found: true, detail: `Search found ${key} in node ${current.id}.` }
        }
        if (current.children.length === 0) {
          const found = current.keys.includes(key)
          if (found) state.found.add(`${current.id}:${key}`)
          return {
            found,
            detail: found
              ? `Search reached leaf ${current.id} and found ${key}.`
              : `Search reached leaf ${current.id}. ${key} is absent.`,
          }
        }
        current = current.children[index]
      }
    },
    range(from: number, to: number, state: MultiwayTreeOperationState) {
      let current = root
      while (current.children.length) {
        state.path.add(current.id)
        current = current.children[upperBound(current.keys, from)]
      }
      state.path.add(current.id)
      const matches: number[] = []
      while (current) {
        for (const key of current.keys) {
          if (key > to)
            return {
              matches,
              detail: `Range [${from}, ${to}] returned ${matches.join(", ") || "no keys"} by following leaf links.`,
            }
          if (key >= from) {
            matches.push(key)
            state.found.add(`${current.id}:${key}`)
          }
        }
        if (!current.next) break
        const next = current.next
        if (next.keys[0] > to) break
        state.links.add(`${current.id}->${next.id}`)
        current = next
        state.path.add(current.id)
      }
      return {
        matches,
        detail: `Range [${from}, ${to}] returned ${matches.join(", ") || "no keys"} by following leaf links.`,
      }
    },
    keys() {
      if (kind === "b-plus-tree") {
        let leaf = root
        while (leaf.children.length) leaf = leaf.children[0]
        const keys: number[] = []
        while (leaf) {
          keys.push(...leaf.keys)
          leaf = leaf.next!
        }
        return keys
      }
      const keys: number[] = []
      const visit = (current: MultiwayNode) => {
        current.keys.forEach((key, index) => {
          if (current.children[index]) visit(current.children[index])
          keys.push(key)
        })
        if (current.children[current.keys.length]) visit(current.children[current.keys.length])
      }
      visit(root)
      return keys
    },
  }

  for (const value of values) model.insert(value, createMultiwayTreeOperationState())
  return model
}

export function mountMultiwayTree(
  rootElement: HTMLElement,
  config: MultiwayTreeConfig,
  kind: TreeKind,
): MountHandle {
  const label = kind === "b-tree" ? "B-tree" : "B+ tree"
  const shell = createStructureShell(
    rootElement,
    kind,
    label,
    `Interactive order-4 ${label}`,
    "multiway-tree",
    "steptrace__multiway-tree",
  )
  const initial = [...config.values]
  let model = createMultiwayTreeModel(kind, initial)
  let state = createMultiwayTreeOperationState()

  const svg = svgEl("svg", "steptrace__multiway-tree-svg") as SVGSVGElement
  svg.setAttribute("viewBox", `0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`)
  svg.setAttribute("role", "img")
  const arrowMarker = svgEl("marker", "steptrace__multiway-tree-arrow")
  arrowMarker.id = `${kind}-next-arrow`
  arrowMarker.setAttribute("viewBox", "0 0 6 6")
  arrowMarker.setAttribute("refX", "6")
  arrowMarker.setAttribute("refY", "3")
  arrowMarker.setAttribute("markerWidth", "5")
  arrowMarker.setAttribute("markerHeight", "5")
  arrowMarker.setAttribute("markerUnits", "strokeWidth")
  arrowMarker.setAttribute("orient", "auto-start-reverse")
  const arrow = svgEl("path", "")
  arrow.setAttribute("d", "M 0 0 L 6 3 L 0 6 Z")
  arrowMarker.append(arrow)
  const defs = svgEl("defs", "")
  defs.append(arrowMarker)
  const edgeLayer = svgEl("g", "steptrace__multiway-tree-edges")
  const frameLayer = svgEl("g", "steptrace__multiway-tree-nodes")
  const keyLayer = svgEl("g", "steptrace__multiway-tree-keys")
  svg.append(defs, edgeLayer, frameLayer, keyLayer)
  shell.stage.append(svg)
  shell.legend(
    [
      { label: "Search Path", mark: "multiway-path", shape: "box" },
      { label: "Split or Merge", mark: "multiway-affected", shape: "box" },
      {
        label: kind === "b-plus-tree" ? "Copied Separator" : "Promoted Median",
        mark: "multiway-special",
        shape: "box",
      },
      { label: "Found Key", mark: "multiway-found", shape: "box" },
    ],
    `${label} state legend`,
  )
  const edgeViews = new Map<string, SVGElement>()
  const frameViews = new Map<string, { group: SVGElement; frame: SVGElement; id: SVGElement }>()
  const keyViews = new Map<string, { group: SVGElement; text: SVGElement }>()
  const { enter, exit, destroy: clearPresence } = createPresence(shell.reducedMotion)

  const place = (element: SVGElement, x: number, y: number) => {
    element.style.transform = `translate(${x}px, ${y}px)`
  }

  const keyInput = shell.input(`${label} key`, "Key", 8)
  keyInput.type = "number"
  keyInput.step = "1"
  keyInput.value = String(config.value ?? "")
  const insert = shell.button("Insert", true)
  const search = shell.button("Search")
  const reset = shell.button("Reset")
  shell.controls.append(keyInput, insert, search)

  let fromInput: HTMLInputElement | null = null
  let toInput: HTMLInputElement | null = null
  let rangeButton: HTMLButtonElement | null = null
  if (kind === "b-plus-tree") {
    fromInput = shell.input("Range start", "From", 8)
    fromInput.type = "number"
    fromInput.step = "1"
    fromInput.value = String(config.range?.[0] ?? "")
    toInput = shell.input("Range end", "To", 8)
    toInput.type = "number"
    toInput.step = "1"
    toInput.value = String(config.range?.[1] ?? "")
    rangeButton = shell.button("Range scan")
    shell.controls.append(fromInput, toInput, rangeButton)
  }
  shell.controls.append(reset)

  function paintTree() {
    const levels: MultiwayNode[][] = []
    const visit = (current: MultiwayNode, depth: number) => {
      ;(levels[depth] ??= []).push(current)
      current.children.forEach((child) => visit(child, depth + 1))
    }
    visit(model.root, 0)
    const rect = svg.getBoundingClientRect()
    const stageWidth = rect.width > 0 ? rect.width : VIEW_WIDTH
    const stageHeight = rect.height > 0 ? rect.height : VIEW_HEIGHT
    const offsets = new Map<string, number[]>()
    const widths = new Map<string, number>()
    for (const nodes of levels)
      for (const node of nodes) {
        const starts = [0]
        for (const key of node.keys) starts.push(starts.at(-1)! + keyWidth(key))
        offsets.set(node.id, starts)
        widths.set(node.id, Math.max(starts.at(-1)!, CELL_WIDTH))
      }

    const leaves = levels.at(-1) ?? []
    const leafWidth = leaves.reduce((sum, leaf) => sum + widths.get(leaf.id)!, 0)
    const gap = Math.max(MIN_GAP, (stageWidth - VIEW_PADDING * 2 - leafWidth) / leaves.length)
    const viewWidth = Math.max(stageWidth, leafWidth + gap * leaves.length + VIEW_PADDING * 2)
    const viewHeight = (stageHeight * viewWidth) / stageWidth
    svg.setAttribute("viewBox", `0 0 ${viewWidth} ${viewHeight}`)

    const rowGap = (viewHeight - VIEW_PADDING - NODE_HEIGHT - ID_BLOCK) / (MAX_LEVELS - 1)
    const centers = new Map<string, number>()
    let cursor = (viewWidth - leafWidth - gap * leaves.length) / 2 + gap / 2
    for (const leaf of leaves) {
      centers.set(leaf.id, cursor + widths.get(leaf.id)! / 2)
      cursor += widths.get(leaf.id)! + gap
    }
    for (let depth = levels.length - 2; depth >= 0; depth--)
      for (const node of levels[depth])
        centers.set(
          node.id,
          (centers.get(node.children[0].id)! + centers.get(node.children.at(-1)!.id)!) / 2,
        )
    const box = (node: MultiwayNode, depth: number) => ({
      left: centers.get(node.id)! - widths.get(node.id)! / 2,
      top: VIEW_PADDING / 2 + depth * rowGap,
      width: widths.get(node.id)!,
    })

    const nextEdges = new Set<string>()
    const nextFrames = new Set<string>()
    const nextKeys = new Set<string>()
    levels.forEach((nodes, depth) => {
      for (const node of nodes) {
        const from = box(node, depth)
        const starts = offsets.get(node.id)!
        node.children.forEach((child, index) => {
          const to = box(child, depth + 1)
          const inset = index === 0 ? NODE_RADIUS : index === node.keys.length ? -NODE_RADIUS : 0
          const id = `->${child.id}`
          nextEdges.add(id)
          let line = edgeViews.get(id)
          if (!line) {
            line = svgEl("path", "steptrace__edge steptrace__multiway-tree-edge")
            edgeLayer.append(line)
            edgeViews.set(id, line)
            enter(line)
          }
          setEdgePath(
            line,
            from.left + starts[index] + inset,
            from.top + NODE_HEIGHT,
            to.left + to.width / 2,
            to.top,
          )
          line.dataset.state =
            state.path.has(node.id) && state.path.has(child.id) ? "path" : "neutral"
        })

        nextFrames.add(node.id)
        let view = frameViews.get(node.id)
        if (!view) {
          const group = svgEl("g", "steptrace__node steptrace__multiway-tree-node")
          const frame = svgEl("rect", "steptrace__multiway-tree-frame")
          frame.setAttribute("height", String(NODE_HEIGHT))
          const id = svgEl("text", "steptrace__node-meta")
          id.textContent = node.id
          group.append(frame, id)
          frameLayer.append(group)
          view = { group, frame, id }
          frameViews.set(node.id, view)
          enter(group)
        }
        place(view.group, from.left, from.top)
        view.frame.style.width = `${from.width}px`
        const beside = node.children.length > 0
        place(
          view.id,
          beside ? from.width + META_GAP : from.width / 2,
          beside ? NODE_HEIGHT / 2 : NODE_HEIGHT + META_GAP,
        )
        view.id.setAttribute("text-anchor", beside ? "start" : "middle")
        view.id.setAttribute("dominant-baseline", beside ? "central" : "hanging")
        view.group.dataset.nodeId = node.id
        view.group.dataset.role = node.children.length ? "internal" : "leaf"
        view.group.dataset.path = state.path.has(node.id) ? "1" : "0"
        view.group.dataset.affected = state.affected.has(node.id) ? "1" : "0"
        view.group.setAttribute(
          "aria-label",
          `${node.children.length ? "Internal node" : "Leaf"} ${node.id}, keys ${node.keys.join(", ") || "empty"}`,
        )

        node.keys.forEach((key, index) => {
          const id = `${kind === "b-plus-tree" && node.children.length ? "s" : "k"}${key}`
          nextKeys.add(id)
          let cell = keyViews.get(id)
          if (!cell) {
            const group = svgEl("g", "steptrace__multiway-tree-key-cell")
            group.dataset.motionItem = ""
            const width = keyWidth(key)
            const divider = svgEl("line", "steptrace__multiway-tree-divider")
            divider.setAttribute("y2", String(NODE_HEIGHT))
            const tint = svgEl("rect", "steptrace__multiway-tree-cell")
            tint.setAttribute("x", String(CELL_INSET))
            tint.setAttribute("y", String(CELL_INSET))
            tint.setAttribute("width", String(width - CELL_INSET * 2))
            tint.setAttribute("height", String(NODE_HEIGHT - CELL_INSET * 2))
            const text = svgEl("text", "steptrace__multiway-tree-key")
            text.setAttribute("x", String(width / 2))
            text.setAttribute("y", String(NODE_HEIGHT / 2))
            text.setAttribute("text-anchor", "middle")
            text.setAttribute("dominant-baseline", "central")
            text.textContent = String(key)
            group.append(tint, divider, text)
            keyLayer.append(group)
            cell = { group, text }
            keyViews.set(id, cell)
            enter(group)
          }
          place(cell.group, from.left + starts[index], from.top)
          cell.group.dataset.key = String(key)
          cell.group.dataset.first = index === 0 ? "1" : "0"
          cell.group.dataset.tone = state.affected.has(node.id)
            ? "affected"
            : state.path.has(node.id)
              ? "path"
              : "neutral"
          cell.group.dataset.state = state.found.has(`${node.id}:${key}`)
            ? "found"
            : key === state.special
              ? "special"
              : "neutral"
        })
      }
    })

    if (kind === "b-plus-tree")
      leaves.slice(0, -1).forEach((leaf, index) => {
        const next = leaves[index + 1]
        const from = box(leaf, levels.length - 1)
        const to = box(next, levels.length - 1)
        const id = `=>${leaf.id}`
        nextEdges.add(id)
        let path = edgeViews.get(id)
        if (!path) {
          path = svgEl("path", "steptrace__edge steptrace__multiway-tree-link")
          path.setAttribute("marker-end", `url(#${kind}-next-arrow)`)
          edgeLayer.append(path)
          edgeViews.set(id, path)
          enter(path)
        }
        const y = from.top + NODE_HEIGHT / 2
        setEdgePath(path, from.left + from.width + 3, y, to.left - 3, y)
        path.dataset.from = leaf.id
        path.dataset.to = next.id
        path.dataset.state = state.links.has(`${leaf.id}->${next.id}`) ? "active" : "neutral"
      })

    for (const [id, line] of edgeViews) {
      if (nextEdges.has(id)) continue
      edgeViews.delete(id)
      exit(line)
    }
    for (const [id, view] of frameViews) {
      if (nextFrames.has(id)) continue
      frameViews.delete(id)
      exit(view.group)
    }
    for (const [id, cell] of keyViews) {
      if (nextKeys.has(id)) continue
      keyViews.delete(id)
      exit(cell.group)
    }
    svg.setAttribute(
      "aria-label",
      `${label} with ${model.keys().length} unique keys in ${levels.length} levels`,
    )
  }

  function paint(message: string) {
    paintTree()
    const count = model.keys().length
    shell.setCounter(String(count), count === 1 ? " record" : " records")
    shell.status.textContent = message
    insert.disabled = count >= MAX_VALUES
    search.disabled = count === 0
    if (rangeButton) rangeButton.disabled = count === 0
  }

  function integerFrom(input: HTMLInputElement, label: string) {
    const value = Number(input.value)
    if (input.value.trim() && Number.isFinite(value) && Number.isInteger(value)) return value
    paint(`${label} must be a finite integer.`)
    return null
  }

  function onInsert() {
    // An empty field inserts a fresh random key, like the other structures.
    if (!keyInput.value.trim()) {
      const taken = new Set(model.keys())
      let random = Math.floor(Math.random() * 90) + 10
      while (taken.has(random)) random = random === 99 ? 10 : random + 1
      keyInput.value = String(random)
    }
    const key = integerFrom(keyInput, "Key")
    if (key == null) return
    state = createMultiwayTreeOperationState()
    const result = model.insert(key, state)
    keyInput.value = ""
    paint(result.detail)
  }

  function onSearch() {
    if (!keyInput.value.trim()) keyInput.value = String(model.root.keys[0] ?? "")
    const key = integerFrom(keyInput, "Key")
    if (key == null) return
    state = createMultiwayTreeOperationState()
    const result = model.search(key, state)
    paint(result.detail)
  }

  function onRange() {
    const from = integerFrom(fromInput!, "From")
    if (from == null) return
    const to = integerFrom(toInput!, "To")
    if (to == null) return
    if (from > to) {
      paint("From must be less than or equal to To.")
      return
    }
    state = createMultiwayTreeOperationState()
    paint(model.range(from, to, state).detail)
  }

  function onReset() {
    model = createMultiwayTreeModel(kind, initial)
    state = createMultiwayTreeOperationState()
    keyInput.value = String(config.value ?? "")
    if (fromInput) fromInput.value = String(config.range?.[0] ?? "")
    if (toInput) toInput.value = String(config.range?.[1] ?? "")
    paint(`Reset to the initial order-4 ${label}.`)
  }

  shell.listen(insert, "click", onInsert)
  shell.listen(search, "click", onSearch)
  shell.listen(reset, "click", onReset)
  if (rangeButton) shell.listen(rangeButton, "click", onRange)
  onEnter(shell, keyInput, onInsert)
  if (fromInput) onEnter(shell, fromInput, onRange)
  if (toInput) onEnter(shell, toInput, onRange)
  paint(
    `Insert or search a key${kind === "b-plus-tree" ? ", or scan a range" : ""}. Order 4 means at most 3 keys per node.`,
  )
  const handle = shell.finish()
  let measured = ""
  const resizeObserver =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          const rect = svg.getBoundingClientRect()
          const size = `${Math.round(rect.width)}x${Math.round(rect.height)}`
          if (rect.width <= 0 || size === measured) return
          measured = size
          paintTree()
        })
  resizeObserver?.observe(svg)
  return {
    destroy() {
      resizeObserver?.disconnect()
      clearPresence()
      handle.destroy()
    },
  }
}

export const mountBTree = (root: HTMLElement, config: MultiwayTreeConfig) =>
  mountMultiwayTree(root, config, "b-tree")

export const mountBPlusTree = (root: HTMLElement, config: MultiwayTreeConfig) =>
  mountMultiwayTree(root, config, "b-plus-tree")
