// Real esbuild output, not a check that a configuration constant exists.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { json, record, string } from "./helpers.mts"
import * as esbuild from "esbuild"
import { assetBuildOptions } from "../scripts/build-options.mts"

const dashboard = fileURLToPath(new URL("..", import.meta.url))

async function write(root: string, relative: string, contents: string) {
  const file = path.join(root, relative)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, contents)
}

function observe(fixtureFile: string, configFile: string, consumerEnvironment: string) {
  const output = execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `const fixtureModule = await import(process.argv[1]);
       const configModule = await import(process.argv[2]);
       const fixture = fixtureModule.default ?? fixtureModule;
       const config = configModule.default ?? configModule;
       console.log(JSON.stringify({
         libraryDebug: fixture.libraryDebug,
         libraryBranch: fixture.libraryBranch,
         externalEnvironment: fixture.readConsumerEnvironment(),
         actualI18nDebug: config.defaultI18nOptions.debug
       }));`,
      pathToFileURL(fixtureFile).href,
      pathToFileURL(configFile).href,
    ],
    { encoding: "utf8", env: { ...process.env, NODE_ENV: consumerEnvironment } },
  )
  const result = record(json(output))
  assert.equal(typeof result.libraryDebug, "boolean")
  assert.equal(typeof result.actualI18nDebug, "boolean")
  return { libraryDebug: result.libraryDebug, actualI18nDebug: result.actualI18nDebug, libraryBranch: string(result.libraryBranch), externalEnvironment: string(result.externalEnvironment) }
}

for (const format of ["esm", "cjs"] as const) {
  test(`${format} distribution emits production branches independently of consumer environment`, async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "dashboard-build-env-"))
    t.after(async () => {
      esbuild.stop()
      await fs.rm(root, { recursive: true, force: true })
    })
    await write(root, "package.json", JSON.stringify({ private: true }))
    await write(
      root,
      "fixture-entry.js",
      `/*! license-witness: original MIT test fixture */
       export const libraryDebug = process.env.NODE_ENV === "development";
       export const libraryBranch = process.env.NODE_ENV === "production"
         ? "production" : "development";
       export { consumerEnvironment as readConsumerEnvironment } from "consumer-env";`,
    )
    await write(
      root,
      "node_modules/consumer-env/package.json",
      JSON.stringify({
        name: "consumer-env",
        version: "0.0.0-test",
        exports: { import: "./index.mjs", require: "./index.cjs" },
      }),
    )
    await write(
      root,
      "node_modules/consumer-env/index.mjs",
      "export function consumerEnvironment() { return process.env.NODE_ENV }",
    )
    await write(
      root,
      "node_modules/consumer-env/index.cjs",
      "exports.consumerEnvironment = () => process.env.NODE_ENV",
    )
    const suffix = format === "esm" ? ".mjs" : ".js"
    const formatOptions = format === "esm"
      ? { format, splitting: true, chunkNames: "chunk-[hash]", outExtension: { ".js": suffix } }
      : { format }
    await esbuild.build({
      ...assetBuildOptions({
        root,
        entryPoints: { fixture: "fixture-entry.js" },
        dist: path.join(root, "fixture"),
      }),
      ...formatOptions,
    })
    // Compile the actual Dashboard config with those same real asset options.
    await esbuild.build({
      ...assetBuildOptions({
        root: dashboard,
        entryPoints: { i18n: "src/i18n/config.ts" },
        dist: path.join(root, "actual"),
      }),
      ...formatOptions,
    })
    const fixtureFile = path.join(root, "fixture", "fixture" + suffix)
    const configFile = path.join(root, "actual", "i18n" + suffix)
    const emitted = await fs.readFile(fixtureFile, "utf8")
    assert.match(emitted, /\/\/ fixture-entry\.js/, "source markers remain readable")
    assert.match(emitted, /license-witness/, "inline legal markers remain present")
    const observations = ["development", "production"].map((environment) => ({
      consumerEnvironment: environment,
      ...observe(fixtureFile, configFile, environment),
    }))
    t.diagnostic(JSON.stringify({
      buildProcessEnvironment: process.env.NODE_ENV ?? "unset",
      format,
      observations,
      scope: "library branches and actual i18n config, external consumer dependency stays external",
    }))
    for (const result of observations) {
      assert.equal(result.externalEnvironment, result.consumerEnvironment)
      assert.equal(result.actualI18nDebug, false, "shipped i18n must not debug even in a development consumer")
      assert.equal(result.libraryDebug, false, "distribution must not retain its development branch")
      assert.equal(result.libraryBranch, "production")
    }
  })
}
