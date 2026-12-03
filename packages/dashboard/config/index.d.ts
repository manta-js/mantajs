type ViteConfig = Record<string, any>

export interface AdminOptions {
  disable?: boolean
  vite?: (config: ViteConfig) => ViteConfig
  [key: string]: unknown
}

export interface B2BDashboardOptions {
  /** Directory created by `b2b-dashboard eject`, relative to the project. */
  ejected?: string
  /** Project directory. Defaults to process.cwd(). */
  cwd?: string
}

export interface DashboardTarget {
  mode: "dist" | "source"
  dir: string
}

export declare function withB2BDashboard<T extends AdminOptions>(
  admin?: T,
  options?: B2BDashboardOptions
): T & { vite: (config: ViteConfig) => ViteConfig }

export declare function composeVite(
  userVite: AdminOptions["vite"],
  target: DashboardTarget
): (config: ViteConfig) => ViteConfig

export declare function createDashboardAliases(
  target: DashboardTarget
): { find: RegExp; replacement: string }[]

export declare function resolveDashboardTarget(options?: B2BDashboardOptions): DashboardTarget

export declare function b2bDashboardVitePlugin(
  target: DashboardTarget,
  aliases: { find: RegExp; replacement: string }[]
): Record<string, unknown>

export interface DraftOrderProvenance {
  upstream: { name: string; version: string; sha256: string }
  /** Adapted admin bundle, relative to the dashboard directory. */
  output: string
}

export declare function b2bDraftOrderVitePlugin(
  target: DashboardTarget,
  provenance?: DraftOrderProvenance
): Record<string, unknown>

export declare const DEDUPE: string[]
export declare const DRAFT_ORDER_ADMIN: "@medusajs/draft-order/admin"
export declare const ENTRIES: Record<string, { dist: string; source: string }>
export declare const PACKAGE_ROOT: string
export declare const PLUGIN_NAME: string
