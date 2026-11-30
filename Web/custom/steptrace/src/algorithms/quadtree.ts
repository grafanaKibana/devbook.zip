import { mountQuadtree, type QuadtreeConfig } from "../families/spatial-partition"
import type { InteractiveStructureDefinition, StepTraceConfig } from "../types"

const DEFAULT_POINTS = [
  { x: 20, y: 70 },
  { x: 70, y: 80 },
  { x: 85, y: 60 },
  { x: 30, y: 25 },
  { x: 75, y: 20 },
]

export function parseQuadtreeConfig(config: StepTraceConfig): QuadtreeConfig {
  const raw = (config as { points?: unknown }).points
  const points = Array.isArray(raw) && raw.length ? raw : DEFAULT_POINTS
  if (
    !points.every(
      (point) =>
        point &&
        typeof point === "object" &&
        [point.x, point.y].every((value) => Number.isInteger(value) && value >= 0 && value < 100),
    )
  )
    throw new Error("steptrace: quadtree points need integer x and y from 0 to 99.")
  return { points: points.map(({ x, y }) => ({ x, y })), capacity: 2 }
}

export const quadtree = {
  id: "quadtree",
  family: "spatial-partition",
  meta: { label: "Quadtree" },
  parse: parseQuadtreeConfig,
  mount: mountQuadtree,
} satisfies InteractiveStructureDefinition<QuadtreeConfig>
