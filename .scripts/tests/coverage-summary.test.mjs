import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { summary } from "../coverage-summary.mjs"

test("summary totals Cobertura and lcov reports per suite", (t) => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "devbook-coverage-test-"))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.mkdirSync(path.join(root, "tooling/run-id"), { recursive: true })
  fs.writeFileSync(path.join(root, "tooling/run-id/coverage.cobertura.xml"), '<coverage line-rate="0.5" lines-covered="3" lines-valid="6">')
  fs.writeFileSync(path.join(root, "scripts.lcov"), "SF:a.mjs\nLF:4\nLH:4\nend_of_record\nSF:b.mjs\nLF:6\nLH:1\nend_of_record\n")
  const table = summary(root)
  assert.match(table, /\| scripts \| 50\.0% \| 5 \/ 10 \|/)
  assert.match(table, /\| tooling \| 50\.0% \| 3 \/ 6 \|/)
  assert.ok(table.indexOf("scripts") < table.indexOf("tooling"))
})

test("summary of a run that produced no reports is an empty table", (t) => {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "devbook-coverage-test-"))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const table = summary(path.join(root, "absent"))
  assert.match(table, /\| --- \| ---: \| ---: \|\n\n/)
  assert.doesNotMatch(table, /\| \w+ \| \d/)
})
