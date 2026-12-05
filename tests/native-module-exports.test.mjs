import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
const require = createRequire(import.meta.url)
// defineConfig's native plugin discovery resolves these compiled module paths.
// Checking the friendly /modules alias alone misses this installation failure.
for (const name of ['documents', 'purchase-rules']) {
  test(`${name} exposes Medusa's discovered compiled module entry`, () => {
    const native = require.resolve(`@b2b/${name}/.medusa/server/src/modules/${name}`)
    const friendly = require.resolve(`@b2b/${name}/modules/${name}`)
    assert.equal(native, friendly)
    assert.ok(native.endsWith(`/modules/${name}/index.js`))
  })
}
