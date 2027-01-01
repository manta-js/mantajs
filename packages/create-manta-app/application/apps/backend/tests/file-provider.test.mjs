import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import os from "node:os"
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
    if (id === "./admin-composition") return { dashboardIntegrations: {} }
    if (id === "@mantajs/approvals/extensions") return { createApprovalsExtension: () => ({ id: "approvals" }) }
    if (id === "./src/lib/file-provider") return { fileProviderModule }
    if (id === "./src/lib/email-provider") return { emailProviderModules }
    if (id === "@mantajs/dashboard/config") return { withB2BDashboard: value => value }
    if (id === "@medusajs/framework/utils") return { loadEnv() {}, defineConfig: value => value }
    if (id === "@mantajs/company-credit/workflows") return { companyCreditExtension: {id:"credit"} }
    if (id === "@mantajs/bank-transfer/lib/extension") return { bankTransferExtension: {id:"bank"} }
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
  assert.deepEqual(result.modules.filter(m=>!m.resolve.includes("bank-transfer")&&m.resolve!=="@medusajs/medusa/payment").map(m => m.resolve), ["@medusajs/medusa/file", "@medusajs/medusa/locking", "@medusajs/medusa/event-bus-redis", "@medusajs/medusa/workflow-engine-redis", "@medusajs/medusa/cache-redis", "@medusajs/medusa/caching"])
  const redisModules=result.modules.filter(m=>m.resolve.includes("redis")||["@medusajs/medusa/locking","@medusajs/medusa/caching"].includes(m.resolve))
  assert.equal(redisModules[0].options.providers[0].options.redisUrl, redis)
  assert.equal(redisModules[1].options.redisUrl, redis)
  assert.equal(redisModules[2].options.redis.redisUrl, redis)
  assert.equal(redisModules[3].options.redisUrl, redis)
  assert.equal(redisModules[4].options.providers[0].options.redisUrl, redis)
  assert.equal(redisModules[4].options.providers[0].is_default, true)
})
test("legacy runtime environment cannot change the static plugin composition", () => {
  const baseline=config(company,{});
  const result=config(company,{MANTA_PROFILE:"b2c",COMMERCE_MODE:"b2b_only",MANTA_DOCUMENTS:"false"});
  assert.deepEqual(result.plugins,baseline.plugins);
  assert.ok(["mixed","b2b_only"].includes(result.plugins[0].options.commerce.mode));
  assert.equal(new Set(result.plugins[0].options.extensions.map(value=>value.id)).size,result.plugins[0].options.extensions.length);
});

test("backend config preserves Cloud default and includes explicitly configured Resend", () => {
  assert.equal(config(company, {}).modules.some(m=>m.resolve==="@medusajs/medusa/notification"),false)
  const env={RESEND_API_KEY:"test-only",RESEND_FROM_EMAIL:"shop@example.test"}
  assert.deepEqual(config(company, env).modules.filter(m=>m.resolve==="@medusajs/medusa/notification"),emailProviderModules(env))
})

function withBuildFixture(run) {
  const previous = process.cwd()
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "manta-private-storage-"))
  const build = path.join(root, ".medusa/server")
  fs.mkdirSync(build, { recursive: true })
  try { return run({root,build}) }
  finally { process.chdir(previous); fs.rmSync(root, {recursive:true,force:true}) }
}
test("private storage resolves to the same durable root in develop and production start", () => withBuildFixture(({root,build})=>{
  process.chdir(root)
  const develop=options({}).private_upload_dir
  process.chdir(build)
  const production=options({}).private_upload_dir
  assert.equal(production,develop)
  assert.equal(production,path.join(root,".medusa/private"))
}))
test("explicit relative private upload roots are anchored to the backend in both modes", () => withBuildFixture(({root,build})=>{
  for(const configured of ["private/uploads","../external-private"]){
    process.chdir(root)
    const develop=options({STARTER_PRIVATE_UPLOAD_DIR:configured}).private_upload_dir
    process.chdir(build)
    const production=options({STARTER_PRIVATE_UPLOAD_DIR:configured}).private_upload_dir
    assert.equal(production,develop)
    assert.equal(production,path.resolve(root,configured))
  }
}))
test("production private uploads survive cleaning the disposable build output", () => withBuildFixture(({root,build})=>{
  process.chdir(build)
  const privateRoot=options({}).private_upload_dir
  fs.mkdirSync(privateRoot,{recursive:true})
  const marker=path.join(privateRoot,"private-persisted-job.pdf")
  fs.writeFileSync(marker,"private test artifact")
  process.chdir(root)
  fs.rmSync(build,{recursive:true,force:true})
  assert.equal(fs.existsSync(marker),true,"persisted File storage must survive Medusa compiler's recursive build cleanup")
}))
test("private storage rejects the build output and all descendants in either launch mode", () => withBuildFixture(({root,build})=>{
  for(const cwd of [root,build])for(const configured of [build,path.join(build,"private"),".medusa/server/private"]){
    process.chdir(cwd)
    assert.throws(()=>options({STARTER_PRIVATE_UPLOAD_DIR:configured}),/private.*build|build.*private/i)
  }
}))
test("private storage rejects symlink aliases into the build or the public directory", () => withBuildFixture(({root,build})=>{
  const publicDir=path.join(root,"static")
  fs.mkdirSync(publicDir,{recursive:true})
  fs.symlinkSync(build,path.join(root,"build-alias"),"dir")
  fs.symlinkSync(publicDir,path.join(root,"public-alias"),"dir")
  for(const cwd of [root,build]){
    process.chdir(cwd)
    for(const configured of ["build-alias/files","public-alias/files"])
      assert.throws(()=>options({STARTER_PRIVATE_UPLOAD_DIR:configured}),/private.*(build|public)|(build|public).*private/i)
  }
}))
