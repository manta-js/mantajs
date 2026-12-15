// Shared by the distribution asset build and its small emitted-code regression.
// Keep output readable: the license scanner consumes source and legal markers.
import type { BuildOptions, Plugin } from "esbuild"

export interface AssetBuildInput { root: string; entryPoints: Record<string, string>; dist: string; plugins?: Plugin[] }

export function assetBuildOptions({ root, entryPoints, dist, plugins = [] }: AssetBuildInput): BuildOptions {
  return {
    absWorkingDir: root,
    entryPoints,
    bundle: true,
    outdir: dist,
    platform: "browser",
    target: "es2022",
    jsx: "automatic",
    loader: { ".json": "json" },
    packages: "external",
    // Published assets must not bake esbuild's unminified browser dev branch.
    // Source/ejected builds remain the consuming application's responsibility.
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    external: ["virtual:medusa/*", "virtual:manta/order-payments-adapter"],
    plugins,
    minify: false,
    sourcemap: false,
    legalComments: "inline",
    logLevel: "warning",
  }
}
