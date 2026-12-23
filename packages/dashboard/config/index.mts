// Selects @mantajs/dashboard in place of @medusajs/dashboard for the Medusa admin
// build. @medusajs/admin-bundler writes `import App from "@medusajs/dashboard"`
// and resolves its stylesheet before writing a relative CSS @import; plugins import
// "@medusajs/dashboard/components", "/hooks" and "/lib". Vite aliases send all
// of them to this package, so the app, its widgets and plugins share one copy
// of every provider and of the QueryClient.
//
// The merchant's admin options, including their own vite callback, are kept.

import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import type { Alias, AliasOptions, Plugin, UserConfig } from "vite"
import type { PluginContext } from "rollup"
import BROWSER_DEPENDENCIES from "./browser-dependencies.json" with { type: "json" }

const require = createRequire(typeof __filename === "string" ? __filename : fileURLToPath(import.meta.url))
const configDirectory = typeof __dirname === "string" ? __dirname : path.dirname(fileURLToPath(import.meta.url))

export interface AdminOptions {
  disable?: boolean
  vite?: (config: UserConfig) => UserConfig | undefined
  [key: string]: unknown
}
export interface B2BDashboardOptions { ejected?: string; cwd?: string; /** Optional application module, selected only at Admin build time. */ orderPaymentsAdapter?: string }
export interface DashboardTarget { mode: "dist" | "source"; dir: string }
export interface DraftOrderProvenance { upstream: { name: string; version: string; sha256: string }; output: string }
type RequireVitePlugin<T extends Plugin> = T
type AliasPluginCompatibility = RequireVitePlugin<DashboardAliasPlugin>
type DraftPluginCompatibility = RequireVitePlugin<DraftOrderPlugin>

export type ViteFactory = (base: UserConfig) => UserConfig
export interface DashboardAliasPlugin {
 name: string; enforce: "pre"
 config(config: UserConfig): void
 configResolved(resolved: { resolve: { alias: readonly Alias[] } }): void
 transform(code: string, id: string): Promise<{code: string; map: null} | null>
}
type ResolveOptions = NonNullable<Parameters<PluginContext["resolve"]>[2]>
interface ResolvedImport { id: string; external?: boolean | "absolute" | "relative" }
export interface DraftOrderResolveContext { resolve(source: string, importer: string | undefined, options?: ResolveOptions): Promise<ResolvedImport | null> }
export interface DraftOrderPlugin {
 load(id: string): string | null
 name: string; enforce: "pre"
 config(config: UserConfig): void
 resolveId(this: DraftOrderResolveContext, source: string, importer: string | undefined, options: ResolveOptions): Promise<string | ResolvedImport | null>
}

// Frontend import boundaries whose browser closures contain CommonJS.
// The emitted-graph regression checks this list; CLI/build helpers stay out.


const PACKAGE_ROOT = path.resolve(configDirectory, "..")
const PLUGIN_NAME = "b2b-dashboard:selection"

// Public entries of @medusajs/dashboard 2.25.2 and their files in this package.
const ENTRIES: Record<string, { dist: string; source: string }> = {
  "": { dist: "dist/app.mjs", source: "src/app.tsx" },
  "/components": { dist: "dist/components.mjs", source: "src/exports/components.tsx" },
  "/hooks": { dist: "dist/hooks.mjs", source: "src/exports/hooks.ts" },
  "/lib": { dist: "dist/lib.mjs", source: "src/exports/lib.ts" },
  "/css": { dist: "dist/app.css", source: "src/index.css" },
}

// Packages that hold React contexts or module state shared between the
// dashboard, widgets and plugins. One copy each.
const DEDUPE = [
  "react",
  "react-dom",
  "react-router-dom",
  "react-router",
  "react-i18next",
  "i18next",
  "@tanstack/react-query",
  "@medusajs/ui",
  "@medusajs/js-sdk",
  "@medusajs/icons",
]

const UPSTREAM = "@medusajs/dashboard"
const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")

const matchesUpstream = (find: Alias["find"]): boolean => {
  if (typeof find === "string") {
    return find === UPSTREAM || find.startsWith(`${UPSTREAM}/`)
  }
  if (find instanceof RegExp) {
    return Object.keys(ENTRIES).some((suffix) => find.test(`${UPSTREAM}${suffix}`))
  }
  return false
}

const normalizeAlias = (alias: AliasOptions | undefined): Alias[] => {
  if (!alias) return []
  if (Array.isArray(alias)) return alias
  return Object.entries(alias).map(([find, replacement]) => ({ find, replacement }))
}

/**
 * Where the dashboard code is taken from: the built package (default) or an
 * ejected copy of its sources.
 */
function resolveDashboardTarget(options: B2BDashboardOptions = {}): DashboardTarget {
  const cwd = options.cwd ?? process.cwd()
  if (options.ejected) {
    const dir = path.resolve(cwd, options.ejected)
    const manifest = path.join(dir, "EJECTED.json")
    if (!fs.existsSync(manifest)) {
      throw new Error(
        `[${PLUGIN_NAME}] ${dir} is not an ejected B2B dashboard (EJECTED.json missing). ` +
          "Run `b2b-dashboard eject` first or remove the `ejected` option."
      )
    }
    return { mode: "source", dir }
  }
  const dist = path.join(PACKAGE_ROOT, ENTRIES[""].dist)
  if (!fs.existsSync(dist)) {
    throw new Error(
      `[${PLUGIN_NAME}] ${dist} is missing. Build @mantajs/dashboard before building the admin.`
    )
  }
  return { mode: "dist", dir: PACKAGE_ROOT }
}

function createDashboardAliases(target: DashboardTarget): Alias[] {
  return Object.entries(ENTRIES).map(([suffix, files]) => ({
    find: new RegExp(`^${escape(UPSTREAM + suffix)}$`),
    replacement: path.join(target.dir, target.mode === "source" ? files.source : files.dist),
  }))
}

/** Medusa's build command imports its own bundler and passes it to Framework's
 * compiler. Strict package managers need not expose that dependency at app root.
 * Framework-owned, direct-app and this package's declared peer layouts remain
 * supported when that consumer command context is absent. */
function consumerAdminBundlerRequire(): ReturnType<typeof createRequire> {
  const appRequire = createRequire(path.join(process.cwd(), "package.json"))
  const missing = (error: unknown) => error instanceof Error && "code" in error && error.code === "MODULE_NOT_FOUND"
  for (const provider of ["@medusajs/medusa", "@medusajs/framework"]) {
    try {
      const providerRequire = createRequire(appRequire.resolve(provider))
      return createRequire(providerRequire.resolve("@medusajs/admin-bundler"))
    } catch (error) { if (!missing(error)) throw error }
  }
  try { return createRequire(appRequire.resolve("@medusajs/admin-bundler")) }
  catch (error) { if (!missing(error)) throw error }
  return createRequire(require.resolve("@medusajs/admin-bundler"))
}

/** Medusa2.25.2 resolves the upstream CSS in Node before Vite sees the import.
 * Select both the resolved file and the exact relative specifier written into
 * the consumer's generated index.css; a package-name alias alone misses them. */
function nativeStylesheetSelection(target: DashboardTarget, root: string | undefined): { aliases: Alias[]; imports: string[] } {
  const bundlerRequire = consumerAdminBundlerRequire()
  const nativeCss = bundlerRequire.resolve(`${UPSTREAM}/css`)
  const selectedCss = path.join(target.dir, target.mode === "source" ? ENTRIES["/css"].source : ENTRIES["/css"].dist)
  const generatedImport = path.relative(path.resolve(root ?? process.cwd()), nativeCss).split(path.sep).join("/")
  const imports = [...new Set([nativeCss, nativeCss.split(path.sep).join("/"), generatedImport])]
  const aliases = imports.map(find => ({
    find: new RegExp(`^${escape(find)}$`), replacement: selectedCss,
  }))
  return { aliases, imports }
}

/**
 * Vite plugin that keeps the selection effective once Vite has merged every
 * config: it refuses a competing alias and, for ejected sources, compiles the
 * stylesheet with Tailwind over those sources.
 */
function b2bDashboardVitePlugin(target: DashboardTarget, aliases: Alias[], stylesheetImports: readonly string[] = []): DashboardAliasPlugin {
  const ours = new Set(aliases.map((a) => a.replacement))
  const selectedCss = path.join(target.dir, ENTRIES["/css"][target.mode])
  const sourceCss = target.mode === "source" ? path.join(target.dir, ENTRIES["/css"].source) : null

  return {
    name: PLUGIN_NAME,
    enforce: "pre",
    config(config) {
      config.optimizeDeps = {
        ...config.optimizeDeps,
        include: [...new Set([
          ...(config.optimizeDeps?.include ?? []),
          ...BROWSER_DEPENDENCIES.dashboard.map((id) => `@mantajs/dashboard > ${id}`),
        ])],
      }
      if (target.mode !== "source") return
      // Ejected sources are application code: let Vite crawl them instead of
      // pre-bundling them as a dependency.
      const include = config.optimizeDeps?.include
      if (Array.isArray(include)) {
        config.optimizeDeps.include = include.filter(
          (id) => id !== UPSTREAM && !id.startsWith(`${UPSTREAM}/`)
        )
      }
    },
    configResolved(resolved) {
      const first = resolved.resolve.alias.find((entry) => matchesUpstream(entry.find))
      if (!first || !ours.has(first.replacement)) {
        throw new Error(
          `[${PLUGIN_NAME}] "${UPSTREAM}" does not resolve to the B2B dashboard ` +
            `(first alias: ${first ? String(first.replacement) : "none"}).`
        )
      }
      // Another plugin's config hook may prepend filesystem aliases after our
      // symbolic app alias was selected. Check each CSS import independently.
      for (const id of stylesheetImports) {
        const firstStyle = resolved.resolve.alias.find(({ find }) => typeof find === "string"
          ? id === find || id.startsWith(`${find}/`)
          : new RegExp(find.source, find.flags).test(id))
        if (!firstStyle || firstStyle.replacement !== selectedCss) {
          throw new Error(
            `[${PLUGIN_NAME}] stylesheet "${id}" does not resolve to the selected dashboard ` +
              `(first alias: ${firstStyle ? String(firstStyle.replacement) : "none"}).`
          )
        }
      }
    },
    async transform(code, id) {
      if (!sourceCss || id.split("?")[0] !== sourceCss) return null
      const req = consumerAdminBundlerRequire()
      // Medusa 2.25.2 already installs its native Tailwind 4 Vite plugin.
      // Resolve the package sources here and let that plugin compile them once.
      const uiRoot = path.resolve(path.dirname(require.resolve("@medusajs/ui")), "../..")
      const input = code
        .replace('@import "tailwindcss";', `@import "${req.resolve("tailwindcss/index.css")}";`)
        .replace('@import "@medusajs/ui-preset/theme.css";', `@import "${req.resolve("@medusajs/ui-preset/theme.css")}";`)
        .replace('@source "../../../design-system/ui/src";',
          `@source "${uiRoot}/dist";\n@source "${path.join(target.dir, "src")}";`)
      return { code: input, map: null }
    },
  }
}

// @medusajs/draft-order, a default plugin of Medusa, imports permission
// hooks exposed by this fork. Its admin bundle is
// replaced by the adaptation in src/extensions/draft-order, made from that
// exact bundle (upstream/draft-order.json). Medusa still discovers the
// plugin and its routes once, through the same import.
const DRAFT_ORDER_ADMIN = "@medusajs/draft-order/admin"
const DRAFT_ORDER_PLUGIN_NAME = "b2b-dashboard:draft-order"

function readDraftOrderProvenance(): DraftOrderProvenance {
  const file = path.join(PACKAGE_ROOT, "upstream/draft-order.json")
  const value: unknown = JSON.parse(fs.readFileSync(file, "utf8"))
  if (!isRecord(value) || !isRecord(value.upstream) || !isRecord(value.output)) throw new Error("Invalid Draft Order provenance")
  const {name, version, sha256} = value.upstream
  const output = value.output.path
  if (typeof name !== "string" || typeof version !== "string" || typeof sha256 !== "string" || typeof output !== "string") throw new Error("Incomplete Draft Order provenance")
  return { upstream: {name, version, sha256}, output }
}

function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null }

const sha256 = (file: string): string => crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex")
const isBare = (id: string): boolean => !id.startsWith(".") && !id.startsWith("/") && !id.startsWith("\0") && !path.isAbsolute(id)

/**
 * Vite plugin that resolves the admin bundle of @medusajs/draft-order to its
 * adaptation. The installed bundle must be the one it was made from; the
 * adaptation's own imports resolve from the installed plugin, which owns
 * those dependencies.
 */
function b2bDraftOrderVitePlugin(target: DashboardTarget, provenance: DraftOrderProvenance = readDraftOrderProvenance()): DraftOrderPlugin {
  const adapted = path.join(target.dir, provenance.output)
  let installed: string | null = null

  return {
    name: DRAFT_ORDER_PLUGIN_NAME,
    load(id) {
      if (id.split("?")[0] !== adapted) return null
      return fs.readFileSync(path.join(target.dir, "dist/draft-i18n.mjs"), "utf8")
    },
    enforce: "pre",
    config(config) {
      // The adaptation is not a prebuilt dependency: its imports go through
      // resolveId below.
      const exclude = config.optimizeDeps?.exclude ?? []
      config.optimizeDeps = {
        ...config.optimizeDeps,
        exclude: exclude.includes(DRAFT_ORDER_ADMIN) ? exclude : [...exclude, DRAFT_ORDER_ADMIN],
      }
      // Bundle the browser closures, not individual failing CJS leaves.
      // Resolve them from the native plugin that owns the adapted imports,
      // including when npm keeps a dependency nested rather than hoisted.
      config.optimizeDeps.include = [...new Set([
        ...(config.optimizeDeps.include ?? []).filter((id) => id !== DRAFT_ORDER_ADMIN),
        `${provenance.upstream.name} > use-sync-external-store/shim`,
        ...BROWSER_DEPENDENCIES.draft.map((id) => `${provenance.upstream.name} > ${id}`),
      ])]
    },
    async resolveId(source, importer, options) {
      if (source === DRAFT_ORDER_ADMIN) {
        const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
        if (!resolved || resolved.external) return null
        const file = resolved.id.split("?")[0]
        if (installed !== file) {
          const { name, version, sha256: expected } = provenance.upstream
          if (sha256(file) !== expected) {
            throw new Error(
              `[${DRAFT_ORDER_PLUGIN_NAME}] ${file} is not the admin bundle of ${name} ${version} ` +
                "that @mantajs/dashboard adapts. Install " + `${name}@${version}.`
            )
          }
          if (!fs.existsSync(adapted)) {
            throw new Error(`[${DRAFT_ORDER_PLUGIN_NAME}] ${adapted} is missing.`)
          }
          installed = file
        }
        return adapted
      }
      if (installed && importer && importer.split("?")[0] === adapted && isBare(source)) {
        return this.resolve(source, installed, { ...options, skipSelf: true })
      }
      return null
    },
  }
}

const ORDER_PAYMENTS_ADAPTER = "virtual:manta/order-payments-adapter"

function orderPaymentsAdapterVitePlugin(entry?: string, cwd = process.cwd()): Plugin {
  const resolved = entry ? path.resolve(cwd, entry) : "\0" + ORDER_PAYMENTS_ADAPTER
  if (entry && !fs.statSync(resolved).isFile()) throw new Error("Order payments adapter must be an application module: " + resolved)
  return {
    name: "b2b-dashboard:order-payments-adapter",
    enforce: "pre",
    resolveId(id) { return id === ORDER_PAYMENTS_ADAPTER ? resolved : null },
    load(id) { return !entry && id === resolved ? "export default function OrderPaymentsAdapter({children}) { return children({}) }" : null },
  }
}

/**
 * Composes the merchant's vite config with the dashboard selection.
 * `userVite` is the merchant's `admin.vite` callback, if any.
 */
function composeVite(userVite: AdminOptions["vite"], target: DashboardTarget, options: Pick<B2BDashboardOptions, "orderPaymentsAdapter" | "cwd"> = {}): ViteFactory {
  const aliases = createDashboardAliases(target)
  return (baseConfig) => {
    const user = (userVite ? userVite(baseConfig) : undefined) ?? {}
    const stylesheet = nativeStylesheetSelection(target, baseConfig.root)
    const userAlias = normalizeAlias(user.resolve?.alias)
    const competing = userAlias.find((entry) => matchesUpstream(entry.find))
    if (competing) {
      throw new Error(
        `[${PLUGIN_NAME}] admin.vite already aliases ${String(competing.find)}. ` +
          "Remove that alias: withB2BDashboard selects the dashboard."
      )
    }
    const dedupe = [...new Set([...(user.resolve?.dedupe ?? []), ...DEDUPE])]
    const include = [...(user.optimizeDeps?.include ?? [])]
    if (target.mode === "dist") {
      // Pre-bundle the four entries together so their shared chunks (contexts,
      // QueryClient) stay single instances in development.
      for (const suffix of ["/components", "/hooks", "/lib"]) {
        if (!include.includes(UPSTREAM + suffix)) include.push(UPSTREAM + suffix)
      }
    }
    return {
      ...user,
      resolve: { ...user.resolve, alias: [...aliases, ...stylesheet.aliases, ...userAlias], dedupe },
      optimizeDeps: { ...user.optimizeDeps, include },
      plugins: [
        b2bDashboardVitePlugin(target, aliases, stylesheet.imports),
        b2bDraftOrderVitePlugin(target),
        orderPaymentsAdapterVitePlugin(options.orderPaymentsAdapter, options.cwd),
        ...(user.plugins ?? []),
      ],
    }
  }
}

/**
 * Returns the `admin` options of medusa-config with the B2B dashboard
 * selected. Every other admin option is returned unchanged.
 *
 *   admin: withB2BDashboard({ backendUrl: "...", vite: (config) => ({...}) })
 *   admin: withB2BDashboard({}, { ejected: "./b2b-dashboard" })
 */
function withB2BDashboard<T extends AdminOptions & {disable: true}>(admin: T, options?: B2BDashboardOptions): T
function withB2BDashboard<T extends AdminOptions = AdminOptions>(admin?: T, options?: B2BDashboardOptions): T & {vite: ViteFactory}
function withB2BDashboard(admin: AdminOptions = {}, options: B2BDashboardOptions = {}): AdminOptions {
  if (admin.disable) return admin
  const target = resolveDashboardTarget(options)
  return { ...admin, vite: composeVite(admin.vite, target, options) }
}

export { withB2BDashboard, orderPaymentsAdapterVitePlugin, ORDER_PAYMENTS_ADAPTER, composeVite, createDashboardAliases, resolveDashboardTarget, b2bDashboardVitePlugin, b2bDraftOrderVitePlugin, DEDUPE, DRAFT_ORDER_ADMIN, ENTRIES, PACKAGE_ROOT, PLUGIN_NAME }

export default {
  withB2BDashboard,
  composeVite,
  createDashboardAliases,
  resolveDashboardTarget,
  b2bDashboardVitePlugin,
  b2bDraftOrderVitePlugin,
  DEDUPE,
  DRAFT_ORDER_ADMIN,
  ENTRIES,
  PACKAGE_ROOT,
  PLUGIN_NAME,
}
