// Selection of the dashboard through the admin vite config, checked with the
// real Vite resolver and the merge admin-bundler performs.

import assert from "node:assert/strict"
import path from "node:path"
import { test } from "node:test"

import type { UserConfig, InlineConfig, ResolvedConfig } from "vite"
import type { TestContext } from "node:test"
import { mergeConfig, resolveConfig } from "vite"

import config from "../config/index.mts"
import { tmpDir, write } from "./helpers.mts"

const { composeVite, withB2BDashboard, resolveDashboardTarget, ENTRIES, PLUGIN_NAME } = config

// The parts of admin-bundler 2.22.5 getViteConfig that the selection meets.
const baseConfig = (root: string): InlineConfig => ({
  root,
  configFile: false,
  logLevel: "silent",
  resolve: { dedupe: ["react", "react-dom"] },
  optimizeDeps: {
    include: ["react", "@medusajs/ui", "@medusajs/dashboard", "@tanstack/react-query"],
  },
  plugins: [],
})

// Mirrors admin-bundler: mergeConfig(baseConfig, options.vite(baseConfig)).
const bundle = (vite: (config: UserConfig) => UserConfig, root: string) => {
  const base = baseConfig(root)
  return mergeConfig(base, vite(base))
}

function ejectedTarget(t: TestContext) {
  const dir = tmpDir(t)
  write(dir, "EJECTED.json", "{}")
  for (const files of Object.values(ENTRIES)) write(dir, files.source, "export default 1\n")
  return { mode: "source" as const, dir }
}

const resolveId = async (resolved: ResolvedConfig, id: string) => {
  const resolver = resolved.createResolver()
  return resolver(id, path.join(resolved.root, "entry.jsx"))
}

test("every public entry of @medusajs/dashboard resolves to the selected copy", async (t) => {
  const target = ejectedTarget(t)
  const root = tmpDir(t)
  const resolved = await resolveConfig(bundle(composeVite(undefined, target), root), "build")
  for (const [suffix, files] of Object.entries(ENTRIES)) {
    assert.equal(await resolveId(resolved, `@medusajs/dashboard${suffix}`), path.join(target.dir, files.source))
  }
})

test("ejected sources are not pre-bundled as a dependency", async (t) => {
  const resolved = await resolveConfig(bundle(composeVite(undefined, ejectedTarget(t)), tmpDir(t)), "serve")
  assert.ok(!(resolved.optimizeDeps.include ?? []).some((id) => id.startsWith("@medusajs/dashboard")))
  assert.ok((resolved.optimizeDeps.include ?? []).includes("@tanstack/react-query"))
})

test("the built package entries are pre-bundled together", async (t) => {
  const vite = composeVite(undefined, { mode: "dist", dir: tmpDir(t) })
  const resolved = await resolveConfig(bundle(vite, tmpDir(t)), "serve")
  for (const id of ["@medusajs/dashboard", "@medusajs/dashboard/components", "@medusajs/dashboard/hooks", "@medusajs/dashboard/lib"]) {
    assert.ok((resolved.optimizeDeps.include ?? []).includes(id), id)
  }
})

test("shared React, router, i18n and query packages are deduplicated", async (t) => {
  const resolved = await resolveConfig(bundle(composeVite(undefined, ejectedTarget(t)), tmpDir(t)), "build")
  for (const name of ["react", "react-dom", "react-router-dom", "react-i18next", "@tanstack/react-query", "@medusajs/ui"]) {
    assert.ok(resolved.resolve.dedupe.includes(name), name)
  }
})

test("the merchant vite callback is called with the base config and kept", async (t) => {
  const target = ejectedTarget(t)
  const root = tmpDir(t)
  let received: UserConfig | undefined
  const merchant = (base: UserConfig): UserConfig => {
    received = base
    return {
      server: { allowedHosts: [".example.com"] },
      define: { __MERCHANT__: "1" },
      resolve: { alias: { "~merchant": "/merchant" }, dedupe: ["lodash"] },
      plugins: [{ name: "merchant-plugin" }],
    }
  }
  const resolved = await resolveConfig(bundle(composeVite(merchant, target), root), "build")
  assert.ok(received)
  assert.equal(received.root, root)
  assert.deepEqual(resolved.server.allowedHosts, [".example.com"])
  assert.equal(resolved.define?.__MERCHANT__, "1")
  assert.ok(resolved.resolve.alias.some((a) => a.find === "~merchant" && a.replacement === "/merchant"))
  assert.ok(resolved.resolve.dedupe.includes("lodash"))
  const names = resolved.plugins.map((p) => p.name)
  assert.ok(names.includes("merchant-plugin"))
  assert.ok(names.includes(PLUGIN_NAME))
  assert.equal(await resolveId(resolved, "@medusajs/dashboard"), path.join(target.dir, ENTRIES[""].source))
})

test("a merchant alias for @medusajs/dashboard is refused", (t) => {
  const target = ejectedTarget(t)
  for (const alias of [
    { "@medusajs/dashboard": "/elsewhere" },
    [{ find: /^@medusajs\/dashboard\/hooks$/, replacement: "/elsewhere" }],
  ]) {
    const vite = composeVite(() => ({ resolve: { alias } }), target)
    assert.throws(() => bundle(vite, tmpDir(t)), /already aliases/)
  }
})

test("a plugin that takes over @medusajs/dashboard stops the build", async (t) => {
  const vite = composeVite(
    () => ({
      plugins: [
        {
          name: "takeover",
          config: () => ({ resolve: { alias: [{ find: "@medusajs/dashboard", replacement: "/other" }] } }),
        },
      ],
    }),
    ejectedTarget(t)
  )
  await assert.rejects(resolveConfig(bundle(vite, tmpDir(t)), "build"), /does not resolve to the B2B dashboard/)
})

test("withB2BDashboard keeps the other admin options", (t) => {
  const target = ejectedTarget(t)
  const admin = withB2BDashboard(
    { path: "/app", backendUrl: "http://localhost:9000", maxUploadFileSize: 10 },
    { ejected: target.dir }
  )
  assert.equal(admin.path, "/app")
  assert.equal(admin.backendUrl, "http://localhost:9000")
  assert.equal(admin.maxUploadFileSize, 10)
  assert.equal(typeof admin.vite, "function")
})

test("withB2BDashboard leaves a disabled admin untouched", () => {
  const admin = { disable: true }
  assert.equal(withB2BDashboard(admin), admin)
})

test("an ejected directory without its manifest is refused", (t) => {
  const dir = tmpDir(t)
  assert.throws(() => resolveDashboardTarget({ ejected: dir }), /EJECTED\.json missing/)
})

test("an ejected path is resolved from the project directory", (t) => {
  const target = ejectedTarget(t)
  const cwd = path.dirname(target.dir)
  assert.deepEqual(resolveDashboardTarget({ ejected: `./${path.basename(target.dir)}`, cwd }), target)
})
