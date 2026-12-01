import type {
  BacktrackRecorder,
  BitsRecorder,
  DPRecorder,
  GraphRecorder,
  PointerRecorder,
  RecTreeRecorder,
  SearchRecorder,
  SortRecorder,
  StringRecorder,
  UnionFindRecorder,
} from "./recorders"
import type { RawGraphEdge, RawGraphNode, StepTraceGraph } from "./graph"

export type AlgorithmKind =
  | "sort"
  | "graph"
  | "search"
  | "string"
  | "pointers"
  | "dp"
  | "unionfind"
  | "bits"
  | "backtrack"
  | "rectree"

export type VisualFamilyId =
  | "array-sort"
  | "distribution-sort"
  | "dp-story"
  | "execution-tree"
  | "graph-state"
  | "heap-selection"
  | "indexed-array-search"
  | "indexed-pointer-window"
  | "interval-track"
  | "linked-topology"
  | "matrix-grid"
  | "monotone-boundary"
  | "prefix-character"
  | "prefix-sum"
  | "run-stack"
  | "stack-sequence"
  | "string-match"
  | "contiguous-storage"
  | "hash-index"
  | "graph-representation"
  | "range-aggregate"
  | "binary-tree"
  | "multiway-tree"
  | "union-find"
  | "spatial-partition"

export interface AlgorithmMeta {
  label: string
  frontierLabel?: string
}

// Algorithms intentionally share one flat fence configuration. The index
// signature keeps extension algorithms possible while the named fields document
// the built-in contract and give the engine/hosts a stable public type.
export interface AlgorithmInput {
  [key: string]: unknown
  algorithm: string
  array: number[]
  target: any
  radix: number
  bucketCount: number
  mode: string
  text: string
  pattern: string
  patterns: string[]
  a: string
  b: string
  n: number
  x: number
  value: number
  width: number
  ops: Array<[string, number, number?]>
  operations: Array<[string, string]>
  start: string
  directed: boolean
}

export interface StepTraceConfig extends Partial<Omit<AlgorithmInput, "algorithm">> {
  algorithm: string
  nodes?: Array<RawGraphNode | number>
  edges?: Array<RawGraphEdge | [number, number, number]>
  speed?: number
  radix?: number
  mode?: string
  bucketCount?: number
  gaps?: number[]
  intervals?: Array<[number, number]>
  shrinkFactor?: number
  depthLimit?: number
  smallPartitionThreshold?: number
  minrun?: number
  values?: number[]
  goal?: string
  weights?: number[]
  days?: number
  blockSize?: number
  variant?: string
  cycle?: boolean
  range?: [number, number]
  k?: number
  capacity?: number
  order?: number
}

export interface StepTraceView<TFrame = unknown> {
  nodes: HTMLElement[]
  stageLayout?: "compact" | "fill"
  stageAlignment?: "bottom" | "center"
  stableStage?: boolean
  paint(frame: TFrame, index?: number, total?: number): void
  watch?(frame: TFrame): WatchRow[]
  summary?(frame: TFrame): string
  destroy?(): void
}

export interface WatchRow {
  k: string
  v: unknown
  sw?: string
  hint?: string
}

declare const visualRendererFrame: unique symbol

export interface VisualRendererFamily<TFrame> {
  readonly [visualRendererFrame]?: TFrame
  id: VisualFamilyId
  createView(frames: readonly TFrame[], built?: BuiltFrames): StepTraceView<TFrame>
}

export interface VisualFamily<TConfig, TRecorder, TFrame> extends VisualRendererFamily<TFrame> {
  createRecorder(config: TConfig): TRecorder
}

export type LegacyRendererId = "bit-grid" | "backtrack-board"

export interface InteractiveStructureDefinition<TConfig = unknown> {
  id: string
  family: VisualFamilyId
  meta: AlgorithmMeta
  parse(config: StepTraceConfig): TConfig
  mount(root: HTMLElement, config: TConfig): MountHandle
}

interface AlgorithmDefinition<
  TKind extends AlgorithmKind,
  TRecorder,
  TExtra extends unknown[] = [],
> {
  id: string
  kind: TKind
  meta: AlgorithmMeta
  run(input: AlgorithmInput, recorder: TRecorder, ...extra: TExtra): void
}

export type SortAlgorithmDefinition = AlgorithmDefinition<"sort", SortRecorder>

export interface FamilyAlgorithmDefinition<
  TKind extends AlgorithmKind,
  TConfig,
  TRecorder,
  TFrame,
> {
  id: string
  kind: TKind
  family: VisualFamily<TConfig, TRecorder, TFrame>
  meta: AlgorithmMeta
  parse(config: StepTraceConfig): TConfig
  run(input: TConfig, recorder: TRecorder): void
}
export type GraphAlgorithmDefinition = AlgorithmDefinition<"graph", GraphRecorder, [StepTraceGraph]>
export type SearchAlgorithmDefinition = AlgorithmDefinition<"search", SearchRecorder>
export type StringVisualProfile = "match" | "z-array" | "boyer-moore"
export interface StringAlgorithmDefinition extends AlgorithmDefinition<"string", StringRecorder> {
  profile?: StringVisualProfile
}
export type PointerAlgorithmDefinition = AlgorithmDefinition<"pointers", PointerRecorder>
export type DPAlgorithmDefinition = AlgorithmDefinition<"dp", DPRecorder>
export type FamilyAdapterKind = "sort" | "graph" | "search" | "string" | "pointers" | "dp"
export interface SortRecorderFrame {
  readonly [key: string]: unknown
  type: string
  array: number[]
  sorted: number[]
  active: number[]
  comparisons: number
  swaps: number
  message: string
}
export interface GraphRecorderFrame {
  readonly [key: string]: unknown
  type: string
  visited: string[]
  frontier: string[]
  message: string
}
export interface SearchRecorderFrame {
  readonly [key: string]: unknown
  type: string
  array: number[]
  lo: number
  hi: number
  comparisons: number
  message: string
}
export interface StringRecorderFrame {
  readonly [key: string]: unknown
  type: string
  text: string
  pattern: string
  shift: number
  found: number[]
  message: string
}
export interface PointerRecorderFrame {
  readonly [key: string]: unknown
  type: string
  array: unknown[]
  pointers: Record<string, number>
  message: string
}
export interface DPRecorderFrame {
  readonly [key: string]: unknown
  type: string
  rowLabels: string[]
  colLabels: string[]
  grid: unknown[][]
  message: string
}

declare module "./recorders" {
  interface SortRecorder {
    frames: SortRecorderFrame[]
  }
  interface GraphRecorder {
    frames: GraphRecorderFrame[]
  }
  interface SearchRecorder {
    frames: SearchRecorderFrame[]
  }
  interface StringRecorder {
    frames: StringRecorderFrame[]
  }
  interface PointerRecorder {
    frames: PointerRecorderFrame[]
  }
  interface DPRecorder {
    frames: DPRecorderFrame[]
  }
}

export type FamilyAdapterFrame<TKind extends FamilyAdapterKind> = {
  sort: SortRecorder["frames"][number]
  graph: GraphRecorder["frames"][number]
  search: SearchRecorder["frames"][number]
  string: StringRecorder["frames"][number]
  pointers: PointerRecorder["frames"][number]
  dp: DPRecorder["frames"][number]
}[TKind]
export type FamilyAdapterDefinition<TKind extends FamilyAdapterKind = FamilyAdapterKind> = {
  sort: SortAlgorithmDefinition
  graph: GraphAlgorithmDefinition
  search: SearchAlgorithmDefinition
  string: StringAlgorithmDefinition
  pointers: PointerAlgorithmDefinition
  dp: DPAlgorithmDefinition
}[TKind]
type FamilyAdapterId<TKind extends FamilyAdapterKind> = {
  sort: "array-sort"
  graph: "graph-state"
  search: "indexed-array-search"
  string: "string-match"
  pointers: "indexed-pointer-window"
  dp: "matrix-grid"
}[TKind]
export type FamilyAdapterVisualFamily<TKind extends FamilyAdapterKind> =
  TKind extends FamilyAdapterKind
    ? VisualRendererFamily<FamilyAdapterFrame<TKind>> & { id: FamilyAdapterId<TKind> }
    : never
export type FamilyAdapterAlgorithmDefinition<TKind extends FamilyAdapterKind = FamilyAdapterKind> =
  TKind extends FamilyAdapterKind
    ? FamilyAdapterDefinition<TKind> & {
        adapter: true
        family: FamilyAdapterVisualFamily<TKind>
      }
    : never
export type UnionFindAlgorithmDefinition = AlgorithmDefinition<"unionfind", UnionFindRecorder>
export type BitsAlgorithmDefinition = AlgorithmDefinition<"bits", BitsRecorder> & {
  legacyRenderer?: "bit-grid"
}
export type BacktrackAlgorithmDefinition = AlgorithmDefinition<"backtrack", BacktrackRecorder> & {
  legacyRenderer?: "backtrack-board"
}
export type RecTreeAlgorithmDefinition = AlgorithmDefinition<"rectree", RecTreeRecorder>

export type BuiltInAlgorithm =
  | FamilyAdapterAlgorithmDefinition
  | SortAlgorithmDefinition
  | FamilyAlgorithmDefinition<AlgorithmKind, unknown, unknown, unknown>
  | GraphAlgorithmDefinition
  | SearchAlgorithmDefinition
  | StringAlgorithmDefinition
  | PointerAlgorithmDefinition
  | DPAlgorithmDefinition
  | UnionFindAlgorithmDefinition
  | BitsAlgorithmDefinition
  | BacktrackAlgorithmDefinition
  | RecTreeAlgorithmDefinition

export interface BuiltFrames {
  kind: AlgorithmKind
  frames: any[]
  family?: VisualRendererFamily<unknown>
  legacyRenderer?: LegacyRendererId
  graph?: StepTraceGraph
  frontierLabel?: string
  endpointSettings?: EndpointSettings
}

export interface EndpointSettings {
  startLabel: string
  targetLabel: string
  options: Array<{ value: string; label: string }>
  start: string
  target: string
}

export interface GraphStateNode {
  id: string
  label: string
  x: number
  y: number
  tagSide?: "left" | "right" | "above" | "below"
}

export interface GraphStateEdge {
  from: string
  to: string
  weight: number
  directed?: boolean
  label?: string
  labelAt?: number
  showDirection?: boolean
}

export type GraphStateDecor =
  | {
      kind: "rect"
      className: string
      x: number
      y: number
      width: number
      height: number
      rx?: number
    }
  | { kind: "line"; className: string; x1: number; y1: number; x2: number; y2: number }
  | { kind: "path"; className: string; d: string }
  | { kind: "text"; className: string; x: number; y: number; text: string }

export type GraphStateNodeRole =
  "neutral" | "frontier" | "active" | "closed" | "accepted" | "rejected"

export type GraphStateEdgeRole =
  "neutral" | "active" | "candidate" | "accepted" | "rejected" | "cut" | "residual"

export interface GraphStateScore {
  id: string
  g: number
  h: number
  f: number
}

export type GraphStateDetail =
  | {
      kind: "heuristic-search"
      policy: "a-star" | "greedy"
      open: readonly GraphStateScore[]
      closed: readonly string[]
      costs: Readonly<Record<string, number>>
      heuristic: Readonly<Record<string, number>>
      comparison: {
        primaryLabel: string
        primaryValue: number | null
        baselineLabel: string
        baselineValue: number | null
        metric: "expansions" | "cost"
      }
    }
  | {
      kind: "dual-search"
      forward: readonly string[]
      backward: readonly string[]
      visited: readonly string[]
      meeting: string | null
    }
  | {
      kind: "edge-relaxation"
      policy: "dijkstra" | "bellman-ford"
      pass: number
      edge: readonly [string, string] | null
      distances: Readonly<Record<string, number>>
      changed: boolean
      previous?: number
    }
  | {
      kind: "component-flood"
      component: number
      frontier: readonly string[]
      visited: readonly string[]
      groups?: readonly (readonly string[])[]
    }
  | {
      kind: "low-link-cuts"
      discovery: Readonly<Record<string, number>>
      low: Readonly<Record<string, number>>
      articulationPoints: readonly string[]
      bridges: readonly (readonly [string, string])[]
    }
  | {
      kind: "low-link-components"
      discovery: Readonly<Record<string, number>>
      low: Readonly<Record<string, number>>
      stack: readonly string[]
      components: readonly (readonly string[])[]
    }
  | {
      kind: "mst-scan"
      pending: readonly GraphStateEdge[]
      accepted: readonly GraphStateEdge[]
      totalWeight: number
      components?: readonly (readonly string[])[]
    }
  | {
      kind: "mst-round"
      round: number
      components: readonly (readonly string[])[]
      choices: readonly GraphStateEdge[]
      totalWeight: number
    }
  | {
      kind: "path-backtrack"
      path: readonly string[]
      candidates: readonly string[]
      rejected: readonly string[]
    }
  | {
      kind: "acyclic-dfs"
      stack: readonly string[]
      order: readonly string[]
      backEdge: readonly [string, string] | null
    }
  | {
      kind: "residual-flow"
      augmentingPath: readonly string[]
      bottleneck: number | null
      totalFlow: number
      flow: Readonly<Record<string, number>>
    }

export interface GraphStateFrame {
  type: string
  profile: string
  nodes: readonly GraphStateNode[]
  edges: readonly GraphStateEdge[]
  decor: readonly GraphStateDecor[]
  start: string | null
  target: string | null
  currentNode: string | null
  currentEdge: readonly [string, string] | null
  selectedEdges: readonly string[]
  nodeState: Readonly<Record<string, GraphStateNodeRole>>
  edgeState: Readonly<Record<string, GraphStateEdgeRole>>
  message: string
  milestone?: string
  detail: GraphStateDetail
}

export interface HostControlHandle {
  destroy(): void
}

export interface HostTabsOptions {
  label: string
  selection?: string | null
  tabs: readonly {
    id: string
    label: string
    panel: HTMLElement
  }[]
  onSelectionChange?(selection: string | null, previous: string | null): void
}

export interface HostTabsHandle extends HostControlHandle {
  readonly selection: string | null
  setSelection(id: string | null): void
  setAvailable(id: string, available: boolean): void
}

export interface StepTraceHost {
  mountTabs?(container: HTMLElement, options: HostTabsOptions): HostTabsHandle
}

export interface MountHandle {
  pause?(): void
  setVisible?(visible: boolean): void
  destroy(): void
}

export interface StepTraceApi {
  VERSION: string
  registerSort(id: string, meta: AlgorithmMeta, run: SortAlgorithmDefinition["run"]): void
  registerGraph(id: string, meta: AlgorithmMeta, run: GraphAlgorithmDefinition["run"]): void
  registerSearch(id: string, meta: AlgorithmMeta, run: SearchAlgorithmDefinition["run"]): void
  registerString(
    id: string,
    meta: AlgorithmMeta,
    run: StringAlgorithmDefinition["run"],
    profile?: StringVisualProfile,
  ): void
  registerPointer(id: string, meta: AlgorithmMeta, run: PointerAlgorithmDefinition["run"]): void
  registerDP(id: string, meta: AlgorithmMeta, run: DPAlgorithmDefinition["run"]): void
  registerUnionFind(id: string, meta: AlgorithmMeta, run: UnionFindAlgorithmDefinition["run"]): void
  registerBits(id: string, meta: AlgorithmMeta, run: BitsAlgorithmDefinition["run"]): void
  registerBacktrack(id: string, meta: AlgorithmMeta, run: BacktrackAlgorithmDefinition["run"]): void
  registerRecTree(id: string, meta: AlgorithmMeta, run: RecTreeAlgorithmDefinition["run"]): void
  listAlgorithms(kind: AlgorithmKind): Array<{ id: string; label: string }>
  kindOf(id: string): AlgorithmKind | null
  buildFrames(config: StepTraceConfig): BuiltFrames
  adjacency(graph: StepTraceGraph): Record<string, string[]>
  mount(root: HTMLElement, config: StepTraceConfig, host?: StepTraceHost): MountHandle
}
