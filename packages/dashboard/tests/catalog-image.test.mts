import test from "node:test"
import assert from "node:assert/strict"
import { catalogImage } from "../src/lib/catalog-image.ts"
test("starter photos use the dashboard origin regardless of the seed port", () => {
  for (const host of ["localhost", "127.0.0.1:9006", "[::1]:9000"]) {
    assert.equal(catalogImage("http://" + host + "/static/manta/manta-tee-black.webp?v=2"), "/static/manta/manta-tee-black.webp?v=2")
  }
})
test("preserves external images, uploads and object URLs", () => {
  for (const url of ["https://cdn.example.com/static/manta/tee.webp", "/static/manta/tee.webp", "http://localhost:9000/static/store/other.webp", "blob:local"]) assert.equal(catalogImage(url), url)
})
