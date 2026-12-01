import { mountGeohash, type GeohashConfig } from "../families/geohash"
import type { InteractiveStructureDefinition, StepTraceConfig } from "../types"

// The Royal Observatory sits just west of the prime meridian, so its cell's
// eastern neighbours share no prefix with it.
const DEFAULT_POINT = { lon: -0.0015, lat: 51.4778 }

export function parseGeohashConfig(config: StepTraceConfig): GeohashConfig {
  const raw = config as { lon?: unknown; lat?: unknown; precision?: unknown }
  const lon = raw.lon ?? DEFAULT_POINT.lon
  const lat = raw.lat ?? DEFAULT_POINT.lat
  const precision = raw.precision ?? 5
  if (typeof lon !== "number" || !(lon >= -180 && lon < 180))
    throw new Error("steptrace: geohash lon must be a number in [-180, 180).")
  if (typeof lat !== "number" || !(lat >= -90 && lat <= 90))
    throw new Error("steptrace: geohash lat must be a number in [-90, 90].")
  if (!Number.isInteger(precision) || (precision as number) < 1 || (precision as number) > 6)
    throw new Error("steptrace: geohash precision must be an integer from 1 to 6.")
  return { lon, lat, precision: precision as number }
}

export const geohash = {
  id: "geohash",
  family: "spatial-partition",
  meta: { label: "Geohash" },
  parse: parseGeohashConfig,
  mount: mountGeohash,
} satisfies InteractiveStructureDefinition<GeohashConfig>
