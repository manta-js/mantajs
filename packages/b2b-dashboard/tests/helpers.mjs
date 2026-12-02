// Fixtures shared by the node:test suites. Everything is created under the OS
// temporary directory and removed by the caller.

import fs from "node:fs"
import os from "node:os"
import path from "node:path"

import { PINNED_MEDUSA } from "../scripts/inventory.mjs"

export function tmpDir(t, prefix = "b2b-dashboard-") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

export function write(root, rel, content) {
  const file = path.join(root, rel)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content)
  return file
}

export const read = (root, rel) => fs.readFileSync(path.join(root, rel), "utf8")

/** A merchant project with the pinned Medusa packages and `extra` installed. */
export function project(t, { config, versions = {}, extra = ["react"] } = {}) {
  const dir = tmpDir(t, "b2b-project-")
  write(dir, "package.json", JSON.stringify({ name: "merchant", private: true }))
  for (const name of [...PINNED_MEDUSA, ...extra]) {
    write(
      dir,
      `node_modules/${name}/package.json`,
      JSON.stringify({ name, version: versions[name] ?? (name === "react" ? "18.3.1" : name.startsWith("@medusajs/") ? "2.23.1" : "1.0.0") })
    )
  }
  if (config) write(dir, config.name, config.text)
  return dir
}

/**
 * A minimal dashboard package: the layout `eject` and `install` read, with
 * sources that import only `react`.
 */
export function dashboardPackage(t, { files = {} } = {}) {
  const dir = tmpDir(t, "b2b-package-")
  write(
    dir,
    "package.json",
    JSON.stringify({
      name: "@mantajs/dashboard",
      version: "0.0.0-test",
      dependencies: { react: "^18.3.1" },
      medusaDashboardFork: { upstream: "@medusajs/dashboard", upstreamVersion: "2.22.5" },
    })
  )
  write(dir, "LICENSE", "MIT License\n")
  write(dir, "NOTICE.md", "# Notice\n")
  write(dir, "PROVENANCE/UPSTREAM.json", JSON.stringify({ excluded: [] }))
  write(dir, "build/ui-preset.cjs", "module.exports = {}\n")
  write(dir, "src/app.tsx", 'import React from "react"\nexport default function App() { return null }\n')
  write(dir, "src/index.css", "@tailwind base;\n")
  write(dir, "src/routes/home/home.tsx", "export const Home = () => null\n")
  write(dir, "src/routes/home/__tests__/home.spec.tsx", "test\n")
  write(dir, "src/lib/thing.test.ts", "test\n")
  for (const [rel, content] of Object.entries(files)) write(dir, rel, content)
  return dir
}
