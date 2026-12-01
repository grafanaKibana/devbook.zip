import {
  makeGraphStateView,
  type GraphStateEdge,
  type GraphStateFrame,
  type GraphStateNode,
} from "../families/graph-state"
import type {
  FamilyAlgorithmDefinition,
  GraphStateEdgeRole,
  GraphStateNodeRole,
  StepTraceConfig,
  VisualFamily,
} from "../types"

interface Config {
  nodes: GraphStateNode[]
  edges: GraphStateEdge[]
}

const NAMES: Record<string, string> = {
  P: "price",
  Q: "quantity",
  S: "subtotal",
  X: "tax",
  D: "discount",
  T: "total",
}
const ROOTS = ["P", "Q", "D"]

const formula = (from: string, to: string): GraphStateEdge => ({
  from,
  to,
  weight: 1,
  directed: true,
  showDirection: true,
})

const name = (id: string) => `${id} (${NAMES[id]})`

class Recorder {
  readonly frames: GraphStateFrame[] = []
  constructor(private readonly config: Config) {}
  record(
    type: string,
    stack: readonly string[],
    finished: readonly string[],
    edge: readonly [string, string] | null,
    backEdge: readonly [string, string] | null,
    message: string,
  ) {
    const current = stack.at(-1) ?? null
    const done = new Set(finished)
    const nodeState: Record<string, GraphStateNodeRole> = {}
    for (const { id } of this.config.nodes)
      nodeState[id] =
        id === current
          ? "active"
          : stack.includes(id)
            ? "frontier"
            : done.has(id)
              ? "closed"
              : "neutral"
    const edgeState: Record<string, GraphStateEdgeRole> = {}
    for (const { from, to } of this.config.edges)
      edgeState[`${from}|${to}`] =
        backEdge?.[0] === from && backEdge[1] === to
          ? "rejected"
          : edge?.[0] === from && edge[1] === to
            ? "active"
            : done.has(from) && done.has(to)
              ? "accepted"
              : "neutral"
    this.frames.push({
      type,
      ...(type === "enter" && stack.length === 1 ? { milestone: `DFS from ${current}` } : {}),
      profile: "dag-check",
      nodes: this.config.nodes,
      edges: this.config.edges,
      decor: [],
      start: ROOTS[0],
      target: null,
      currentNode: current,
      currentEdge: edge,
      selectedEdges: [],
      nodeState,
      edgeState,
      message,
      detail: {
        kind: "acyclic-dfs",
        stack: [...stack],
        order: [...finished].reverse(),
        backEdge,
      },
    })
  }
}

const family: VisualFamily<Config, Recorder, GraphStateFrame> = {
  id: "graph-state",
  createRecorder: (config) => new Recorder(config),
  createView: makeGraphStateView,
}

function parse(config: StepTraceConfig): Config {
  const edges = [
    formula("P", "S"),
    formula("Q", "S"),
    formula("S", "X"),
    formula("S", "T"),
    formula("X", "T"),
    formula("D", "T"),
  ]
  if (config.cycle === true) edges.push(formula("T", "P"))
  return {
    nodes: [
      { id: "P", label: "P", x: 90, y: 70 },
      { id: "Q", label: "Q", x: 90, y: 250 },
      { id: "S", label: "S", x: 240, y: 160 },
      { id: "X", label: "X", x: 390, y: 70 },
      { id: "D", label: "D", x: 390, y: 250 },
      { id: "T", label: "T", x: 540, y: 160 },
    ],
    edges,
  }
}

function run(config: Config, recorder: Recorder) {
  const stack: string[] = []
  const finished: string[] = []
  const outgoing = (id: string) => config.edges.filter((edge) => edge.from === id)
  recorder.record(
    "start",
    stack,
    finished,
    null,
    null,
    "Every cell starts unvisited. DFS marks a cell active while its formula inputs are explored and finished once all of them are.",
  )

  const visit = (id: string): readonly [string, string] | null => {
    stack.push(id)
    recorder.record(
      "enter",
      stack,
      finished,
      null,
      null,
      `Enter ${name(id)}: it joins the DFS stack.`,
    )
    for (const { to } of outgoing(id)) {
      const edge = [id, to] as const
      if (stack.includes(to)) {
        recorder.record(
          "back-edge",
          stack,
          finished,
          edge,
          edge,
          `${id}→${to} returns to ${to}, still on the stack: ${stack.slice(stack.indexOf(to)).join(" → ")} → ${to} is a circular reference.`,
        )
        return edge
      }
      if (finished.includes(to)) {
        recorder.record(
          "cross-edge",
          stack,
          finished,
          edge,
          null,
          `${id}→${to} reaches finished ${to}: safe, ${to} already sits after ${id} in the order.`,
        )
        continue
      }
      recorder.record(
        "tree-edge",
        stack,
        finished,
        edge,
        null,
        `${id}→${to} reaches unvisited ${to}: descend.`,
      )
      const cycle = visit(to)
      if (cycle) return cycle
    }
    stack.pop()
    finished.push(id)
    recorder.record(
      "finish",
      stack,
      finished,
      null,
      null,
      `Finish ${name(id)}: everything it feeds is placed, so it goes in front of them.`,
    )
    return null
  }

  for (const root of ROOTS) {
    if (finished.includes(root)) continue
    const cycle = visit(root)
    if (cycle) {
      recorder.record(
        "done",
        stack,
        finished,
        null,
        cycle,
        `Cycle found: no cell on ${cycle[1]}'s loop can be evaluated first, so no topological order exists.`,
      )
      return
    }
  }
  recorder.record(
    "done",
    stack,
    finished,
    null,
    null,
    `No edge returned to the stack, so the graph is acyclic. Evaluation order: ${[...finished].reverse().join(" → ")}.`,
  )
}

export const dagCheck = {
  id: "dag-check",
  kind: "graph",
  family,
  meta: { label: "DAG Check" },
  parse,
  run,
} satisfies FamilyAlgorithmDefinition<"graph", Config, Recorder, GraphStateFrame>
