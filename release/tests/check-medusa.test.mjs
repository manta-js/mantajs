import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {checkMedusa} from '../check-medusa.mjs'
const read = file => JSON.parse(readFileSync(new URL('../../'+file,import.meta.url)))
const version = read('package.json').devDependencies['@medusajs/medusa']
test('the published suite, its sources and both starter locks agree with Medusa', () => {
  checkMedusa(version,read)
  assert.throws(() => checkMedusa('2.999.999', read), /must use Medusa/)
  for (const suffix of ['manta','forge-sales-desk-backend','forge-approvals','manta-sales-desk-approvals-backend']) {
    assert.throws(() => checkMedusa(version, file => {
      const value = read(file)
      if (file.endsWith('/locks/'+suffix+'.json')) value.packages['node_modules/@medusajs/medusa'].version = '2.0.0'
      return value
    }), /must use Medusa/)
  }
})
