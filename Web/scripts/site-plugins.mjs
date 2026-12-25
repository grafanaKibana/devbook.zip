import fs from "node:fs"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

export const STAMP = ".devbook-ready.json"

export function headOf(plugin) {
  const result = spawnSync("git", ["rev-parse", "--show-toplevel", "HEAD"], {
    cwd: plugin,
    encoding: "utf8",
  })
  const [root, head] = result.status === 0 ? result.stdout.trim().split("\n") : []
  return root && fs.realpathSync(root) === fs.realpathSync(plugin) ? head : null
}

export function preparedPlugins(directory, sources, lockfile, names) {
  const unlocked = names.find((name) => !lockfile.plugins?.[name])
  if (unlocked) return { stale: `${unlocked} lock entry` }
  let stamp
  try {
    stamp = JSON.parse(fs.readFileSync(path.join(directory, STAMP), "utf8"))
  } catch {
    return { stale: STAMP }
  }
  if (JSON.stringify(stamp.sources) !== JSON.stringify(sources)) return { stale: "plugin sources" }
  if (!fs.existsSync(path.join(directory, "index.ts"))) return { stale: "index.ts" }
  const heads = {}
  for (const [name, entry] of Object.entries(lockfile.plugins ?? {})) {
    const plugin = path.join(directory, name)
    if (!fs.existsSync(plugin)) return { stale: name }
    if (entry.commit === "local") continue
    let dependencies
    try {
      ;({ dependencies = {} } = JSON.parse(fs.readFileSync(path.join(plugin, "package.json"), "utf8")))
    } catch {
      return { stale: `${name}/package.json` }
    }
    if (!fs.existsSync(path.join(plugin, "dist"))) return { stale: `${name}/dist` }
    if (Object.keys(dependencies).length > 0 && !fs.existsSync(path.join(plugin, "node_modules")))
      return { stale: `${name}/node_modules` }
    heads[name] = headOf(plugin)
    if (!heads[name] || heads[name] !== stamp.plugins?.[name]) return { stale: `${name} commit` }
  }
  return { heads }
}

function install(...args) {
  const result = spawnSync(
    process.execPath,
    ["./quartz/bootstrap-cli.mjs", "plugin", "install", ...args],
    { stdio: "inherit" },
  )
  if (result.status !== 0) process.exit(result.status ?? 1)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.chdir(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."))
  const { extractPluginName, readLockfile, readPluginsJson, writeLockfile } = await import(
    "../quartz/cli/plugin-data.js"
  )
  const directory = path.resolve(".quartz/plugins")
  const sources = (readPluginsJson()?.plugins ?? []).map((entry) => entry.source)
  const lockfile = readLockfile() ?? { plugins: {} }
  const { stale, heads } = preparedPlugins(
    directory,
    sources,
    lockfile,
    sources.map(extractPluginName),
  )
  fs.rmSync(path.join(directory, STAMP), { force: true })
  if (stale) {
    console.log(`Reinstalling Quartz plugins: ${stale} is not ready`)
    fs.rmSync(directory, { recursive: true, force: true })
    install("--from-config")
  } else {
    // --latest rebuilds only when upstream differs from the lockfile commit, so the lockfile
    // must name the commit each reused plugin was built from.
    let changed = false
    for (const [name, head] of Object.entries(heads)) {
      if (lockfile.plugins[name].commit === head) continue
      lockfile.plugins[name].commit = head
      changed = true
    }
    if (changed) writeLockfile(lockfile)
    console.log(`Reusing ${Object.keys(lockfile.plugins).length} prepared Quartz plugins`)
  }
  install("--latest")
  const plugins = {}
  for (const [name, entry] of Object.entries(readLockfile()?.plugins ?? {})) {
    if (entry.commit === "local") continue
    plugins[name] = headOf(path.join(directory, name))
    if (!plugins[name]) {
      console.warn(`Not stamping Quartz plugins: ${name} has no readable commit`)
      process.exit(0)
    }
  }
  fs.writeFileSync(path.join(directory, STAMP), JSON.stringify({ sources, plugins }))
}
