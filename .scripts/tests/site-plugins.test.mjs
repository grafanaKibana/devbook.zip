import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { STAMP, headOf, preparedPlugins } from "../../Web/scripts/site-plugins.mjs"

const sources = ["github:quartz-community/search", "./linked"]
const lockfile = { plugins: { search: { commit: "old" }, linked: { commit: "local" } } }
const names = ["search", "linked"]

function git(cwd, ...args) {
  const result = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" })
  assert.equal(result.status, 0, result.stderr)
}

function prepared(t) {
  const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "devbook-plugins-test-"))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const search = path.join(root, "search")
  fs.mkdirSync(path.join(search, "dist"), { recursive: true })
  fs.mkdirSync(path.join(search, "node_modules"))
  fs.writeFileSync(path.join(search, "package.json"), JSON.stringify({ dependencies: { a: "1" } }))
  git(search, "init", "-q")
  git(search, "commit", "-q", "--allow-empty", "-m", "built")
  fs.mkdirSync(path.join(root, "linked"))
  fs.writeFileSync(path.join(root, "index.ts"), "")
  fs.writeFileSync(path.join(root, STAMP), JSON.stringify({ sources, plugins: { search: headOf(search) } }))
  return root
}

test("plugins stamped by a successful update are reused at their built commits", (t) => {
  const root = prepared(t)
  assert.deepEqual(preparedPlugins(root, sources, lockfile, names), { heads: { search: headOf(path.join(root, "search")) } })
})

test("missing stamp, changed sources or lost artifacts force a full reinstall", (t) => {
  assert.equal(preparedPlugins(prepared(t), [...sources, "github:x/new"], lockfile, names).stale, "plugin sources")
  assert.equal(preparedPlugins(prepared(t), sources, lockfile, [...names, "new"]).stale, "new lock entry")
  for (const removed of [STAMP, "index.ts", "linked", "search/dist", "search/node_modules", "search/package.json"]) {
    const root = prepared(t)
    fs.rmSync(path.join(root, removed), { recursive: true })
    assert.ok(preparedPlugins(root, sources, lockfile, names).stale, removed)
  }
})

test("a plugin moved past its stamped commit is not trusted", (t) => {
  const root = prepared(t)
  git(path.join(root, "search"), "commit", "-q", "--allow-empty", "-m", "updated but not rebuilt")
  assert.equal(preparedPlugins(root, sources, lockfile, names).stale, "search commit")
})

test("a damaged plugin repository never resolves to an enclosing repository", (t) => {
  const root = prepared(t)
  git(root, "init", "-q")
  git(root, "commit", "-q", "--allow-empty", "-m", "enclosing")
  const search = path.join(root, "search")
  fs.rmSync(path.join(search, ".git"), { recursive: true })
  fs.mkdirSync(path.join(search, ".git"))
  assert.equal(headOf(search), null)
  assert.equal(preparedPlugins(root, sources, lockfile, names).stale, "search commit")
})
