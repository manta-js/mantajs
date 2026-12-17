import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
const catalog = JSON.parse(fs.readFileSync(new URL("../src/lib/catalog-seed.json", import.meta.url), "utf8"))

test("sports presentation retains the four stable owned handles and uses an actual shoe asset for Skyline Runner White", () => {
  assert.deepEqual(catalog.products.map((product) => product.id), ["essential-tee", "studio-sweatshirt", "white-tee", "everyday-jogger"])
  const runner = catalog.products.find((product) => product.id === "white-tee")
  assert.equal(runner.name, "Skyline Runner White")
  assert.equal(runner.category, "Running shoes")
  assert.equal(runner.image, "skyline-runner-white.webp")
  assert(runner.sizes.length > 1 && runner.sizes.every((size) => /^\d+$/.test(size)), "Shoes use numeric shoe sizes")
  assert(fs.existsSync(new URL(`../static/manta/${runner.image}`, import.meta.url)))
  assert.equal(catalog.products.find((product) => product.id === "essential-tee").name, "Pace Training Tee Black")
  assert(catalog.products.every((product) => product.tradePrice > 0 && product.tradePrice < product.price))
})

test("starter image URLs resolve on the deployed host", () => {
  const script = fs.readFileSync(new URL("../src/scripts/seed-manta.ts", import.meta.url), "utf8")
  assert.equal(script.split("`/static/manta/${product.image}`").length - 1, 2)
  assert(!script.includes("STARTER_BACKEND_URL}/static/manta/"))
  for (const product of catalog.products) assert(fs.existsSync(new URL("../static/manta/" + product.image, import.meta.url)))
})
