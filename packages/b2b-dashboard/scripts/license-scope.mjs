// License scope of the forked dashboard.
//
// Medusa 2.22.5 ships the dashboard under MIT except for the Enterprise
// Materials listed in ENTERPRISE-LICENSE.md (tag v2.22.5). This module holds
// the dashboard part of that list and scans a source tree, a build output, an
// ejected copy or a packed archive for anything that came from those files.
//
// The list is data only. It lets the fork prove what it does not contain.

import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

export const ENTERPRISE_LICENSE = {
  tag: "v2.22.5",
  url: "https://raw.githubusercontent.com/medusajs/medusa/v2.22.5/ENTERPRISE-LICENSE.md",
  sha256: "454be20d23bd8e39075396f29f7cc2ec7852251408448de530b90741fb309648",
}

// Paths relative to packages/admin/dashboard/src. A trailing slash covers the
// whole directory.
export const ENTERPRISE_DASHBOARD_PATHS = [
  "routes/policies/",
  "routes/roles/",
  "routes/no-permissions/",
  "routes/users/user-detail/components/user-role-section/",
  "hooks/api/rbac-policies.tsx",
  "hooks/api/rbac-roles.tsx",
  "hooks/use-require-rbac-feature.tsx",
  "hooks/use-resource-permissions.tsx",
  "components/authentication/route-permission-guard/",
  "components/common/permission-guard/",
  "components/common/role-guard/",
  "components/common/required-permissions-section/",
  "dashboard-app/routes/wrap-route-loaders.ts",
  "lib/permissions/",
  "providers/permissions-provider/",
  "routes/login/components/sso-login.tsx",
]

const stripExtension = (p) => p.replace(/\.(tsx?|jsx?|mjs|cjs)$/, "")

export function isEnterprisePath(relative) {
  const rel = relative.split(path.sep).join("/").replace(/^\.?\//, "")
  return ENTERPRISE_DASHBOARD_PATHS.some((entry) => {
    if (entry.endsWith("/")) {
      return rel === entry.slice(0, -1) || rel.startsWith(entry)
    }
    return rel === entry || stripExtension(rel) === stripExtension(entry)
  })
}

// Names exported by the Enterprise files. Their presence in the fork means a
// file was copied or an integration was left behind.
export const ENTERPRISE_SYMBOLS = [
  "AccessDenied",
  "ActorPolicy",
  "ActorRole",
  "DEFAULT_LANDING_ROUTES",
  "NO_PERMISSIONS_ROUTE",
  "OPERATION_IMPLICATIONS",
  "PermissionError",
  "PermissionGuard",
  "PermissionRouteHandle",
  "PermissionsContext",
  "PermissionsProvider",
  "PermissionsRequirement",
  "PermissionsRequirementsContext",
  "PermissionsRequirementsProvider",
  "RequiredPermissionsSection",
  "RoleGuard",
  "RoutePermissionGuard",
  "SsoLogin",
  "UserRoleSection",
  "NoPermissions",
  "assignablePoliciesQueryKey",
  "assignableRolesQueryKey",
  "buildPermission",
  "buildPermissionLookup",
  "checkPermissions",
  "invalidateMePermissions",
  "isPermissionError",
  "mePermissionsQueryKey",
  "mePermissionsQueryOptions",
  "parsePermission",
  "rbacPoliciesQueryKeys",
  "rbacRolesQueryKeys",
  "readRequirementFromHandle",
  "useCanOpenTranslations",
  "useMePermissions",
  "usePermissions",
  "useRegisterPermissions",
  "useRequireRbacFeature",
  "useRequiredPermissions",
  "useResourcePermissions",
  "wrapRouteLoaders",
]

// Families of names exported by the Enterprise hooks (use*Permissions,
// useRbac*, CRUD hooks over roles and policies).
const ENTERPRISE_SYMBOL_FAMILIES = [
  /\buse[A-Z][A-Za-z]*Permissions\b/g,
  /\buse(?:Create|Update|Delete|Add|Remove)?Rbac[A-Za-z]*\b/g,
]

// Files that name the Enterprise paths and symbols on purpose: the
// provenance manifests and this scanner.
export const SCAN_ALLOW = [
  /^PROVENANCE\//,
  /^EJECTED\.json$/,
  /^scripts\/license-scope\.mjs$/,
]

const SPECIFIER_RE =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["']([^"']+)["']/g

const BUNDLE_SOURCE_COMMENT_RE = /^\/\/ (src\/[^\s]+)$/gm

const TEXT_EXTENSIONS = /\.(tsx?|jsx?|mjs|cjs|d\.ts|map|json|css|md)$/

function listFiles(root) {
  const out = []
  const walk = (dir) => {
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

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex")

// Resolves a relative specifier against the file that imports it, then
// returns the path relative to the nearest `src` directory.
function srcRelative(file, specifier, srcRoot) {
  if (!specifier.startsWith(".")) return null
  const target = path.resolve(path.dirname(file), specifier)
  const rel = path.relative(srcRoot, target)
  if (rel.startsWith("..")) return null
  return rel
}

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length
}

// The default Cloud plugin imports one public ABI name that is also used by
// Enterprise. Only the exact export of our original Community implementation
// is permitted; declarations, imports, calls and every other symbol stay banned.
function isCommunityPublicAlias(file, text, index, name) {
  if (name !== "usePermissions") return false
  const start = text.lastIndexOf("\n", index) + 1
  const next = text.indexOf("\n", index)
  const line = text.slice(start, next === -1 ? text.length : next)
  const sourceOrTypes = /^(?:src\/exports\/hooks\.ts|exports\/hooks\.ts|(?:dist\/)?types\/exports\/hooks\.d\.ts|exports\/hooks\.d\.ts)$/
  const esm = /^(?:dist\/)?hooks\.mjs$/
  const cjs = /^(?:dist\/)?hooks\.js$/
  const allowed =
    (sourceOrTypes.test(file) && /^export \{ useCommunityPluginAccess as usePermissions \} from "\.\.\/hooks\/use-community-plugin-access";?$/.test(line)) ||
    (esm.test(file) && /^  useCommunityPluginAccess as usePermissions,?$/.test(line)) ||
    (cjs.test(file) && /^  usePermissions: \(\) => useCommunityPluginAccess,?$/.test(line))
  return allowed && index === start + line.indexOf(name)
}

/**
 * Scans a directory. `srcRoot` is the directory that mirrors the upstream
 * `src` layout (used to resolve relative imports and file paths).
 * `excludedHashes` holds the sha256 of every upstream Enterprise file so that
 * renamed copies are still caught.
 */
export function scanTree(root, { srcRoot = null, excludedHashes = [], allow = [] } = {}) {
  const findings = []
  const hashes = new Set(excludedHashes)
  const allowed = (file) => allow.some((re) => re.test(file))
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

    // esbuild keeps a `// src/...` comment above every bundled module.
    for (const match of text.matchAll(BUNDLE_SOURCE_COMMENT_RE)) {
      if (isEnterprisePath(match[1].replace(/^src\//, ""))) {
        findings.push({ file: rel, kind: "enterprise-bundled-module", detail: match[1] })
      }
    }

    // Source maps list every original file.
    if (file.endsWith(".map")) {
      try {
        for (const source of JSON.parse(text).sources ?? []) {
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
        if (isCommunityPublicAlias(rel, text, match.index, name)) continue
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
export function scanArchive(tgz, options = {}) {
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

export function readExcludedHashes(packageRoot) {
  const manifest = path.join(packageRoot, "PROVENANCE", "UPSTREAM.json")
  if (!fs.existsSync(manifest)) return []
  const data = JSON.parse(fs.readFileSync(manifest, "utf8"))
  return (data.excluded ?? []).map((entry) => entry.sha256).filter(Boolean)
}
