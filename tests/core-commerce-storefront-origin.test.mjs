import assert from "node:assert/strict"
import { createRequire, registerHooks } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import test from "node:test"

const root = fileURLToPath(new URL("../", import.meta.url))
const dashboard = process.env.CORE_DASHBOARD_ROOT || path.join(root, "packages/b2b-dashboard")
const esbuild = createRequire(import.meta.url)("esbuild")

test("the real Core prebuild preserves native storefront configuration for independent consumers", async (t) => {
  // Capture the generator's actual esbuild options, before compiling its large
  // entry or reaching generated-file writes. No source-text/options replica.
  const captureKey = Symbol.for("core-commerce-test-build-capture")
  const stop = new Error("stop before Core compilation and generated output")
  let captured
  globalThis[captureKey] = { build: async (options) => { captured = options; throw stop } }
  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === "esbuild") return { url: "core-commerce-test:esbuild", shortCircuit: true }
      return nextResolve(specifier, context)
    },
    load(url, context, nextLoad) {
      if (url === "core-commerce-test:esbuild") return { format: "commonjs", source: 'module.exports = globalThis[Symbol.for("core-commerce-test-build-capture")]', shortCircuit: true }
      return nextLoad(url, context)
    },
  })
  const originalArgv = process.argv
  process.argv = [...process.argv, "--dashboard-root", dashboard]
  try {
    await assert.rejects(import("../scripts/build-core-commerce.mjs"), (error) => error === stop)
  } finally {
    process.argv = originalArgv
    hooks.deregister()
    delete globalThis[captureKey]
  }
  assert.ok(captured, "the actual generator must have supplied its build options")
  const nativeFile = path.join(dashboard, "src/lib/storefront.ts")
  const distribution = await esbuild.build({
    ...captured,
    // Import the real module so every actual generator onLoad adapter runs.
    // Compiling its contents as stdin would silently bypass those plugins.
    stdin: { contents: `export { MEDUSA_STOREFRONT_URL } from ${JSON.stringify(nativeFile)}`, sourcefile: "core-storefront-fragment.mjs", resolveDir: root },
    metafile: false,
  })
  const artifact = distribution.outputFiles[0].text
  const observed = []
  const cases = [
    { name: "consumer A", define: JSON.stringify("https://shop-a.example.test"), expected: "https://shop-a.example.test" },
    { name: "consumer B", define: JSON.stringify("https://shop-b.example.test:8443"), expected: "https://shop-b.example.test:8443" },
    // admin-bundler uses options.storefrontUrl ?? "", then JSON.stringify.
    { name: "native option absent means empty relative origin", define: JSON.stringify(""), expected: "" },
    { name: "explicit undefined keeps native fallback", define: "undefined", expected: "http://localhost:8000" },
    { name: "explicit null keeps native fallback", define: "null", expected: "http://localhost:8000" },
    { name: "defined false is preserved", define: "false", expected: false },
    { name: "defined zero is preserved", define: "0", expected: 0 },
    { name: "no consumer define is safe", expected: "http://localhost:8000" },
  ]
  for (const scenario of cases) {
    const consumer = await esbuild.build({
      stdin: { contents: artifact, sourcefile: "published-core-storefront.mjs" },
      bundle: true,
      platform: "node",
      format: "cjs",
      target: "es2022",
      define: { ...(scenario.define === undefined ? {} : { __STOREFRONT_URL__: scenario.define }), __BACKEND_URL__: JSON.stringify("https://api.example.test") },
      write: false,
      minify: true,
      logLevel: "silent",
    })
    const context = { module: { exports: {} } }
    assert.doesNotThrow(() => vm.runInNewContext(consumer.outputFiles[0].text, context, { timeout: 1000 }), scenario.name)
    observed.push(context.module.exports.MEDUSA_STOREFRONT_URL)
    assert.equal(context.module.exports.MEDUSA_STOREFRONT_URL, scenario.expected, scenario.name)
    if (typeof scenario.expected === "string" && scenario.expected.startsWith("https://")) assert.ok(!consumer.outputFiles[0].text.includes("localhost:8000"), "configured consumer must eliminate the native fallback")
    t.diagnostic(scenario.name + ": " + JSON.stringify(context.module.exports.MEDUSA_STOREFRONT_URL))
  }
  assert.notEqual(observed[0], observed[1], "one generic distribution must support both origins")
})
