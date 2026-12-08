import 'reflect-metadata'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { require as tsxRequire } from 'tsx/cjs/api'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
for (const [name, table] of [['documents', 'manta_document_template'], ['purchase-rules', 'purchase_minimum_version']]) {
  test(`${name} initializes when the other module already recorded the shared historical migration`, async () => {
    const directory = join(root, 'packages', name, 'src/modules', name, 'migrations')
    const applied = new Set(['Migration20261124010000'])
    const pending = readdirSync(directory).filter(file => /^Migration.*\.ts$/.test(file)).sort().filter(file => !applied.has(file.slice(0, -3)))
    const statements = []
    for (const file of pending) {
      const Class = tsxRequire(join(directory, file), import.meta.url)[file.slice(0, -3)]
      assert.equal(typeof Class, 'function', 'the named migration export is loadable through the pinned TypeScript loader')
      const migration = new Class({}, {})
      await migration.up()
      statements.push(...migration.getQueries().map(String))
      if (file.includes(name === 'documents' ? 'Documents' : 'PurchaseRules')) {
        const rollback = new Class({}, {})
        await rollback.down()
        assert.deepEqual(rollback.getQueries(), [], 'catch-up rollback must preserve existing history')
      }
    }
    const creation = statements.findIndex(sql => sql.toLowerCase().includes(`create table if not exists "${table}"`))
    assert.ok(creation >= 0, 'own initialization must not disappear behind another module ledger entry')
    const alteration = statements.findIndex(sql => sql.toLowerCase().includes(`alter table "${table}"`))
    assert.ok(alteration < 0 || alteration > creation, 'create precedes actor attribution upgrade')
  })
}
