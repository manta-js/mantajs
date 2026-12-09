// Dashboard 2.23.1 Admin integrations are MIT. Restricted backend modules
// remain excluded by policy. This scanner checks recognizable paths, imports
// and provenance markers; it does not establish licensing compliance.

import { readJson, record, stringField } from "./tool-data.mts"

export interface ScanFinding { file: string; kind: string; line?: number; detail?: string }
export interface ScanOptions { srcRoot?: string | null; excludedHashes?: string[]; allow?: RegExp[] }
export class LicenseScanError extends Error {
  readonly findings: ScanFinding[]
  constructor(message: string, findings: ScanFinding[]) { super(message); this.findings = findings }
}

import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

export const ENTERPRISE_LICENSE = { tag: "v2.23.1", url: "https://raw.githubusercontent.com/medusajs/medusa/v2.23.1/ENTERPRISE-LICENSE.md", sha256: "f7f84d2626d7641f81e2817304298aa8b7930d3ad879750021be5a01dc726de9" }
export const ENTERPRISE_DASHBOARD_PATHS = ["packages/modules/rbac/", "packages/modules/providers/auth-oidc/", "packages/modules/audit/", "@medusajs/rbac/", "@medusajs/auth-oidc/", "@medusajs/audit/"]
export const ENTERPRISE_BACKEND_PACKAGES = ["@medusajs/rbac", "@medusajs/auth-oidc", "@medusajs/audit"]

const stripExtension = (p: string) => p.replace(/\.(tsx?|jsx?|m[jt]s|c[jt]s)$/, "")

export function isEnterprisePath(relative: string): boolean {
  const rel = relative.split(path.sep).join("/").replace(/^\.?\//, "")
  return ENTERPRISE_DASHBOARD_PATHS.some((entry) => {
    if (entry.endsWith("/")) {
      return rel === entry.slice(0, -1) || rel.startsWith(entry)
    }
    return rel === entry || stripExtension(rel) === stripExtension(entry)
  })
}

export const ENTERPRISE_SYMBOLS: string[] = []
const ENTERPRISE_SYMBOL_FAMILIES: RegExp[] = []

// Files that name the Enterprise paths and symbols on purpose: the
// provenance manifests and this scanner. All files under upstream/ are skipped;
// the allowlist is a trust boundary, not a way to verify that directory.
export const SCAN_ALLOW = [
  /^upstream\//,
  /^EJECTED\.json$/,
  /^scripts\/license-scope\.m[jt]s$/,
]

const SPECIFIER_RE =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["']([^"']+)["']/g

const BUNDLE_SOURCE_COMMENT_RE = /^\/\/ (src\/[^\s]+)$/gm

const TEXT_EXTENSIONS = /\.(tsx?|jsx?|m[jt]s|c[jt]s|d\.ts|map|json|css|md)$/

function listFiles(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules") continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile()) out.push(full)
    }
  }
  walk(root)
  return out.sort()
}

const sha256 = (buffer: Buffer) => createHash("sha256").update(buffer).digest("hex")

// Resolves a relative specifier against the file that imports it, then
// returns the path relative to the nearest `src` directory.
function srcRelative(file: string, specifier: string, srcRoot: string): string | null {
  if (!specifier.startsWith(".")) return null
  const target = path.resolve(path.dirname(file), specifier)
  const rel = path.relative(srcRoot, target)
  if (rel.startsWith("..")) return null
  return rel
}

function lineOf(text: string, index: number): number {
  return text.slice(0, index).split("\n").length
}

/**
 * Scans a directory. `srcRoot` is the directory that mirrors the upstream
 * `src` layout (used to resolve relative imports and file paths).
 * `excludedHashes` optionally supplies exact-byte SHA-256 fingerprints. The
 * shipped manifest has no excluded hashes or symbol signatures. Renamed or
 * transformed copies without recognizable markers are therefore not detected.
 */
export function scanTree(root: string, { srcRoot = null, excludedHashes = [], allow = [] }: ScanOptions = {}): ScanFinding[] {
  const findings: ScanFinding[] = []
  const hashes = new Set(excludedHashes)
  const allowed = (file: string) => allow.some((re) => re.test(file))
  for (const file of listFiles(root)) {
    const rel = path.relative(root, file).split(path.sep).join("/")
    if (allowed(rel)) continue
    if (srcRoot && file.startsWith(srcRoot + path.sep)) {
      const srcRel = path.relative(srcRoot, file)
      if (isEnterprisePath(srcRel)) {
        findings.push({ file: rel, kind: "enterprise-path", detail: srcRel })
      }
    }
    const buffer = fs.readFileSync(file)
    if (hashes.has(sha256(buffer))) {
      findings.push({ file: rel, kind: "enterprise-file-hash" })
    }
    if (!TEXT_EXTENSIONS.test(file)) continue
    const text = buffer.toString("utf8")

    for (const match of text.matchAll(SPECIFIER_RE)) {
      const spec = match[1]
      const resolved = srcRoot ? srcRelative(file, spec, srcRoot) : null
      const hit =
        (resolved && isEnterprisePath(resolved)) ||
        ENTERPRISE_BACKEND_PACKAGES.some(name => spec === name || spec.startsWith(name + "/")) ||
        ENTERPRISE_DASHBOARD_PATHS.some((entry) =>
          spec.includes("/" + stripExtension(entry.replace(/\/$/, "")))
        )
      if (hit) {
        findings.push({
          file: rel,
          line: lineOf(text, match.index),
          kind: "enterprise-import",
          detail: spec,
        })
      }
    }

    // Recognize retained esbuild `// src/...` comments when present.
    for (const match of text.matchAll(BUNDLE_SOURCE_COMMENT_RE)) {
      if (isEnterprisePath(match[1].replace(/^src\//, ""))) {
        findings.push({ file: rel, kind: "enterprise-bundled-module", detail: match[1] })
      }
    }

    // Inspect source paths recorded in source maps, when present.
    if (file.endsWith(".map")) {
      try {
        const data = record(JSON.parse(text) as unknown, "source map")
        if (data.sources !== undefined && !Array.isArray(data.sources)) throw new Error("source map sources must be an array")
        for (const item of data.sources ?? []) {
          const source = stringField(item, "source map source")
          const idx = source.lastIndexOf("src/")
          if (idx >= 0 && isEnterprisePath(source.slice(idx + 4))) {
            findings.push({ file: rel, kind: "enterprise-source-map", detail: source })
          }
        }
      } catch {}
    }

    for (const name of ENTERPRISE_SYMBOLS) {
      const re = new RegExp(`\\b${name}\\b`, "g")
      for (const match of text.matchAll(re)) {
                findings.push({
          file: rel,
          line: lineOf(text, match.index),
          kind: "enterprise-symbol",
          detail: name,
        })
      }
    }
    for (const family of ENTERPRISE_SYMBOL_FAMILIES) {
      for (const match of text.matchAll(family)) {
        findings.push({
          file: rel,
          line: lineOf(text, match.index),
          kind: "enterprise-symbol",
          detail: match[0],
        })
      }
    }
  }
  return findings
}

/** Unpacks an npm archive (.tgz) into a temporary directory and scans it. */
export function scanArchive(tgz: string, options: ScanOptions = {}): ScanFinding[] {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "license-scope-"))
  try {
    execFileSync("tar", ["-xzf", tgz, "-C", dir])
    const root = path.join(dir, "package")
    const srcRoot = fs.existsSync(path.join(root, "src")) ? path.join(root, "src") : null
    return scanTree(root, { ...options, srcRoot })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

export function readExcludedHashes(packageRoot: string): string[] {
  const manifest = path.join(packageRoot, "upstream", "dashboard.json")
  if (!fs.existsSync(manifest)) return []
  const data = record(readJson(manifest), "dashboard provenance")
  if (data.excluded === undefined) return []
  if (!Array.isArray(data.excluded)) throw new Error("excluded must be an array")
  return data.excluded.flatMap((entry: unknown) => {
    const hash = record(entry, "excluded entry").sha256
    return hash ? [stringField(hash, "excluded sha256")] : []
  })
}
