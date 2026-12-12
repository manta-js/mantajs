import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import ts from "typescript"
import { fileProviderModule } from "../src/lib/file-provider.ts"
import { emailProviderModules } from "../src/lib/email-provider.ts"

const company = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const profiles = [company]
const options = env => fileProviderModule(env).options.providers[0].options

test("local File provider defaults remain buildable without runtime URL variables", () => {
  const module = fileProviderModule({})
  assert.equal(module.resolve, "@medusajs/medusa/file")
  assert.equal(module.options.providers[0].resolve, "@medusajs/medusa/file-local")
  assert.equal(module.options.providers[0].id, "local")
  assert.deepEqual(options({}), { upload_dir: "static", private_upload_dir:path.resolve(".medusa/private"), backend_url: "http://localhost:9000/static" })
})
test("private document files have a storage root outside the public directory", () => {
  const value=options({})
  assert.equal(value.private_upload_dir,path.resolve(".medusa/private"))
  assert.notEqual(value.private_upload_dir,path.resolve(value.upload_dir))
})
test("private storage refuses the public directory and paths nested in it", () => {
  for(const value of ["static","static/private"]){
    assert.throws(()=>options({STARTER_PRIVATE_UPLOAD_DIR:value}),/private.*public|public.*private/i)
  }
})
test("local uploads use each configured backend origin and preserve its actual port", () => {
  for (const origin of ["http://127.0.0.1:39101", "http://localhost:39102/", "https://shop.example.test"]) {
    assert.equal(options({ STARTER_BACKEND_URL: origin }).backend_url, new URL(origin).origin + "/static")
  }
})
test("asset override is the complete public directory URL including an optional path prefix", () => {
  for (const [asset, expected] of [
    ["https://cdn.example.test/shop/static/", "https://cdn.example.test/shop/static"],
    ["https://cdn.example.test/", "https://cdn.example.test"],
  ]) {
    assert.equal(options({ STARTER_BACKEND_URL: "http://localhost:39101", STARTER_ASSET_URL: asset }).backend_url, expected)
  }
})
test("invalid configured URLs fail instead of silently publishing localhost image URLs", () => {
  for (const name of ["STARTER_BACKEND_URL", "STARTER_ASSET_URL"]) {
    for (const value of ["", "/static", "not-a-url", "ftp://host/static", "https://user:password@host", "https://host/?x=1", "https://host/#anchor", "https://host/?", "https://host/#", " https://host/"]) {
      assert.throws(() => options({ [name]: value }), new RegExp(name))
    }
  }
  assert.throws(() => options({ STARTER_BACKEND_URL: "https://host/prefix" }), /origin without a path/)
})

function config(profile, environment) {
  const module = { exports: {} }
  const resolve = id => {
    if (id === "./src/lib/file-provider") return { fileProviderModule }
    if (id === "./src/lib/email-provider") return { emailProviderModules }
    if (id === "@mantajs/dashboard/config" && environment.MANTA_PROFILE === "b2c") throw new Error("Native B2C must not load Manta")
    if (id === "@mantajs/dashboard/config") return { withB2BDashboard: value => value }
    if (id === "@medusajs/framework/utils") return { loadEnv() {}, defineConfig: value => value }
    if (id === "./src/lib/commerce-policy") return { getCommerceMode: () => "mixed" }
    if (id === "./src/lib/commerce-mode") return { STARTER_DEFAULT_MODE: "mixed" }
    if (id === "./src/lib/manta-plugins") return { mantaPlugins: () => [], bankTransferModules:()=>[], enabledFlag:(_name,value)=>value==="true" }
    throw new Error(`Unexpected config dependency ${id}`)
  }
  const code = ts.transpileModule(fs.readFileSync(path.join(profile, "medusa-config.ts"), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 } }).outputText
  new Function("require", "module", "exports", "process", code)(resolve, module, module.exports, { env: environment, cwd: () => profile })
  return module.exports
}
for (const profile of profiles) {
  test(`${path.basename(profile)} config includes the native File module with runtime URL`, () => {
    const result = config(profile, { STARTER_BACKEND_URL: "http://localhost:39101" })
    assert.deepEqual(result.modules.filter(m => m.resolve === "@medusajs/medusa/file"), [fileProviderModule({ STARTER_BACKEND_URL: "http://localhost:39101" })])
    assert.equal(config(profile, {}).modules[0].options.providers[0].options.backend_url, "http://localhost:9000/static")
  })
}
test("company config preserves all Redis providers alongside File", () => {
  const redis = "redis://localhost:6391"
  const result = config(company, { REDIS_URL: redis, STARTER_BACKEND_URL: "https://backend.example.test" })
  assert.deepEqual(result.modules.map(m => m.resolve), ["@medusajs/medusa/file", "@medusajs/medusa/locking", "@medusajs/medusa/event-bus-redis", "@medusajs/medusa/workflow-engine-redis", "@medusajs/medusa/cache-redis", "@medusajs/medusa/caching"])
  assert.equal(result.modules[1].options.providers[0].options.redisUrl, redis)
  assert.equal(result.modules[2].options.redisUrl, redis)
  assert.equal(result.modules[3].options.redis.redisUrl, redis)
  assert.equal(result.modules[4].options.redisUrl, redis)
  assert.equal(result.modules[5].options.providers[0].options.redisUrl, redis)
  assert.equal(result.modules[5].options.providers[0].is_default, true)
})
test("native B2C config loads no Manta dependency and registers no company plugin", () => {
  const result = config(company, { MANTA_PROFILE: "b2c", STARTER_BACKEND_URL: "http://localhost:9000" })
  assert.deepEqual(result.plugins, [])
  assert.equal(result.modules[0].resolve, "@medusajs/medusa/file")
})

test("backend config preserves Cloud default and includes explicitly configured Resend", () => {
  assert.equal(config(company, {}).modules.some(m=>m.resolve==="@medusajs/medusa/notification"),false)
  const env={RESEND_API_KEY:"test-only",RESEND_FROM_EMAIL:"shop@example.test"}
  assert.deepEqual(config(company, env).modules.filter(m=>m.resolve==="@medusajs/medusa/notification"),emailProviderModules(env))
})
