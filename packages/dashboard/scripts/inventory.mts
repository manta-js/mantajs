// Dependency inventory: which packages the dashboard sources import, which
// version the package expects and what the project actually resolves.

import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import semver from "semver"

import { DEDUPE } from "../config/index.mts"
import { readJson, record, stringField } from "./tool-data.mts"
import type { DashboardPackage } from "./tool-data.mts"

export interface InventoryRow { name: string; expected: string | null; installed: string | null; imported: boolean; status: "ok" | "missing" | "version-mismatch" }
export interface Inventory { rows: InventoryRow[]; blocking: InventoryRow[] }

// Statements start a line, so text such as `Moved from "x"` in JSX or strings
// is not read as an import. Dynamic imports may appear anywhere.
const SPECIFIER_RES = [
  /^[ \t]*(?:import|export)\b[^"'`;()=]*?\bfrom\s*(["'])([^"'\s]+)\1/gm,
  /^[ \t]*import\s*(["'])([^"'\s]+)\1/gm,
  /\bimport\(\s*(["'])([^"'\s]+)\1\s*\)/g,
]
const PACKAGE_NAME_RE = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/
const SOURCE_RE = /\.(tsx?|jsx?|m[jt]s)$/
const TEST_RE = /(__tests__\/|\.spec\.|\.test\.)/

// Target host release, distinct from the vendored MIT source provenance.
const TARGET_HOST_MEDUSA = "2.23.1"

// These native host packages must all resolve to the target release.
export const PINNED_MEDUSA = [
  "@medusajs/admin-bundler",
  "@medusajs/admin-shared",
  "@medusajs/admin-vite-plugin",
  "@medusajs/dashboard",
  "@medusajs/framework",
  "@medusajs/js-sdk",
  "@medusajs/icons",
  "@medusajs/medusa",
]

export const packageName = (specifier: string): string | null => {
  if (specifier.startsWith("virtual:") || specifier.startsWith("node:")) return null
  const parts = specifier.split("/")
  return specifier.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0]
}

export function listSources(dir: string): string[] {
  const out: string[] = []
  const walk = (current: string): void => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (SOURCE_RE.test(entry.name)) out.push(full)
    }
  }
  walk(dir)
  return out.sort()
}

/** Bare packages imported by runtime sources (tests excluded). */
export function importedPackages(srcDir: string): string[] {
  const names = new Set<string>()
  for (const file of listSources(srcDir)) {
    const rel = path.relative(srcDir, file).split(path.sep).join("/")
    if (TEST_RE.test(rel)) continue
    const text = fs.readFileSync(file, "utf8")
    for (const re of SPECIFIER_RES) {
      for (const match of text.matchAll(re)) {
        const name = packageName(match[2])
        if (name && PACKAGE_NAME_RE.test(name)) names.add(name)
      }
    }
  }
  return [...names].sort()
}

function installedVersion(projectDir: string, name: string): string | null {
  const req = createRequire(path.join(projectDir, "package.json"))
  try {
    return stringField(record(readJson(req.resolve(`${name}/package.json`)), name).version, `${name}.version`)
  } catch {
    // Packages whose exports hide package.json: walk node_modules directly.
    let dir = projectDir
    while (true) {
      const candidate = path.join(dir, "node_modules", name, "package.json")
      if (fs.existsSync(candidate)) {
        return stringField(record(readJson(candidate), name).version, `${name}.version`)
      }
      const parent = path.dirname(dir)
      if (parent === dir) return null
      dir = parent
    }
  }
}

/**
 * Builds the inventory for `projectDir`. `packageJson` is the dashboard's
 * package.json, `srcDir` the sources that will run (package or ejected copy).
 */
export function buildInventory({ projectDir, packageJson, srcDir }: { projectDir: string; packageJson: Partial<Pick<DashboardPackage, "dependencies" | "peerDependencies">>; srcDir: string }): Inventory {
  const declared = { ...packageJson.peerDependencies, ...packageJson.dependencies }
  const imported = importedPackages(srcDir)
  // Vite resolves these runtimes from the host even when only a dependency
  // imports them. Their presence and versions must match the dashboard too.
  const shared = DEDUPE.filter((name) => declared[name])
  const rows: InventoryRow[] = []
  for (const name of [...new Set([...imported, ...PINNED_MEDUSA, ...shared])].sort()) {
    const installed = installedVersion(projectDir, name)
    const expected = PINNED_MEDUSA.includes(name) ? TARGET_HOST_MEDUSA : declared[name] ?? null
    let status: InventoryRow["status"] = "ok"
    if (!installed) status = "missing"
    else if (expected && !semver.satisfies(installed, expected)) status = "version-mismatch"
    rows.push({ name, expected, installed, imported: imported.includes(name), status })
  }
  // Type-only imports (e.g. @medusajs/types) are erased at build time.
  const typeOnly = new Set(["@medusajs/types", "@tanstack/query-core"])
  const blocking = rows.filter(
    (row) => row.status !== "ok" && !(row.status === "missing" && typeOnly.has(row.name))
  )
  return { rows, blocking }
}
