// Shared by the distribution asset build and its small emitted-code regression.
// Keep output readable: the license scanner consumes source and legal markers.
export function assetBuildOptions({ root, entryPoints, dist, plugins = [] }) {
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
    external: ["virtual:medusa/*"],
    plugins,
    minify: false,
    sourcemap: false,
    legalComments: "inline",
    logLevel: "warning",
  }
}
