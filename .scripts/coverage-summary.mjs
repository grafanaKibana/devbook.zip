import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

export function lineTotals(report) {
  if (report.includes("<coverage")) {
    return {
      covered: Number(report.match(/lines-covered="(\d+)"/)?.[1] ?? 0),
      valid: Number(report.match(/lines-valid="(\d+)"/)?.[1] ?? 0),
    }
  }
  let covered = 0
  let valid = 0
  for (const [, key, value] of report.matchAll(/^(LH|LF):(\d+)$/gm))
    key === "LH" ? (covered += Number(value)) : (valid += Number(value))
  return { covered, valid }
}

export function reports(directory) {
  const found = []
  if (!fs.existsSync(directory)) return found
  for (const entry of fs.readdirSync(directory, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue
    const file = path.join(entry.parentPath, entry.name)
    if (entry.name === "coverage.cobertura.xml")
      found.push([path.relative(directory, file).split(path.sep)[0], file])
    else if (entry.name.endsWith(".lcov")) found.push([path.basename(entry.name, ".lcov"), file])
  }
  return found.sort(([a], [b]) => a.localeCompare(b))
}

export function summary(directory) {
  const rows = reports(directory).map(([suite, file]) => {
    const { covered, valid } = lineTotals(fs.readFileSync(file, "utf8"))
    const percent = valid ? ((100 * covered) / valid).toFixed(1) : "0.0"
    return `| ${suite} | ${percent}% | ${covered} / ${valid} |`
  })
  return [
    "## Line coverage",
    "",
    "| Suite | Lines | Covered / total |",
    "| --- | ---: | ---: |",
    ...rows,
    "",
    "Node suites count only the modules their tests load. .NET suites count every line of the tested assembly.",
    "",
  ].join("\n")
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  console.log(summary(process.argv[2]))
