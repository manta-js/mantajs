// Copies the dashboard sources into the merchant project so they can be
// edited, then checks the copy against the Enterprise exclusions.
// Never overwrites: the target directory must not exist.

import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { buildInventory } from "./inventory.mjs"
import { SCAN_ALLOW, readExcludedHashes, scanTree } from "./license-scope.mjs"

export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
export const DEFAULT_EJECT_DIR = "b2b-dashboard"

const TEST_RE = /(^|\/)(__tests__(\/|$)|[^/]*\.spec\.[jt]sx?$|[^/]*\.test\.[jt]sx?$)/

// Copied next to src/: the build-only Tailwind preset and the notices.
const COMPANIONS = ["LICENSE", "NOTICE.md", "PROVENANCE", "build/ui-preset.cjs"]

const sha256 = (file) => createHash("sha256").update(fs.readFileSync(file)).digest("hex")

export function eject({ projectDir, outDir = DEFAULT_EJECT_DIR, packageRoot = PACKAGE_ROOT }) {
  const target = path.resolve(projectDir, outDir)
  if (!fs.existsSync(path.join(projectDir, "package.json"))) {
    throw new Error(`${projectDir} has no package.json`)
  }
  if (path.relative(projectDir, target).startsWith("..")) {
    throw new Error(`${target} is outside the project`)
  }
  // Inside src/admin the native extension discovery would read the copy as
  // merchant extensions.
  const rel = path.relative(projectDir, target).split(path.sep).join("/")
  if (rel === "src/admin" || rel.startsWith("src/admin/")) {
    throw new Error("eject into a directory outside src/admin")
  }
  if (fs.existsSync(target)) {
    throw new Error(`${target} already exists; nothing was changed`)
  }

  const staging = `${target}.partial-${process.pid}`
  fs.mkdirSync(staging, { recursive: true })
  try {
    const files = []
    const srcRoot = path.join(packageRoot, "src")
    fs.cpSync(srcRoot, path.join(staging, "src"), {
      recursive: true,
      filter: (source) => {
        const r = path.relative(srcRoot, source).split(path.sep).join("/")
        return r === "" || !TEST_RE.test(r)
      },
    })
    for (const companion of COMPANIONS) {
      const from = path.join(packageRoot, companion)
      if (!fs.existsSync(from)) throw new Error(`package file missing: ${companion}`)
      fs.cpSync(from, path.join(staging, companion), { recursive: true })
    }
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else files.push({ path: path.relative(staging, full).split(path.sep).join("/"), sha256: sha256(full) })
      }
    }
    walk(staging)

    const findings = scanTree(staging, {
      srcRoot: path.join(staging, "src"),
      excludedHashes: readExcludedHashes(packageRoot),
      allow: SCAN_ALLOW,
    })
    if (findings.length) {
      const error = new Error(`license scan failed on the ejected copy (${findings.length} findings)`)
      error.findings = findings
      throw error
    }

    const packageJson = JSON.parse(fs.readFileSync(path.join(packageRoot, "package.json"), "utf8"))
    const inventory = buildInventory({ projectDir, packageJson, srcDir: path.join(staging, "src") })
    const manifest = {
      from: { name: packageJson.name, version: packageJson.version },
      upstream: packageJson.medusaDashboardFork,
      license_scan: { findings: 0, allow: SCAN_ALLOW.map(String) },
      dependencies: inventory.rows,
      files: files.sort((a, b) => a.path.localeCompare(b.path)),
    }
    fs.writeFileSync(path.join(staging, "EJECTED.json"), JSON.stringify(manifest, null, 2) + "\n")
    fs.renameSync(staging, target)
    return { target, files: files.length, inventory }
  } catch (error) {
    fs.rmSync(staging, { recursive: true, force: true })
    throw error
  }
}

/** Lists the ejected files that differ from the ejection manifest. */
export function ejectedChanges(dir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "EJECTED.json"), "utf8"))
  const changed = []
  for (const file of manifest.files) {
    const full = path.join(dir, file.path)
    if (!fs.existsSync(full)) changed.push({ path: file.path, status: "deleted" })
    else if (sha256(full) !== file.sha256) changed.push({ path: file.path, status: "modified" })
  }
  return changed
}
