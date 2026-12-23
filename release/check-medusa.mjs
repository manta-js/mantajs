import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export function checkMedusa(latest, read, includeLocks = true) {
  assert.match(latest, /^2\.\d+\.\d+$/, 'Review the latest stable Medusa release')
  const cli = 'packages/create-manta-app'
  const pin = (value, file) => assert.equal(value, latest, file + ' must use Medusa ' + latest)
  const root = read('package.json')
  pin(root.devDependencies['@medusajs/medusa'], 'package.json')
  for (const dir of ['', ...root.workspaces, cli+'/application/apps/backend']) {
    const file = (dir ? dir+'/' : '')+'package.json'
    const pkg = read(file)
    for (const group of ['dependencies','devDependencies','peerDependencies']) {
      for (const [name, value] of Object.entries(pkg[group] || {})) {
        if (name.startsWith('@medusajs/') && name !== '@medusajs/ui' && /^2\./.test(value)) pin(value, file+' '+name)
      }
    }
  }
  pin(read(cli+'/UPSTREAM.json').version, 'CLI upstream')
  for (const source of ['dashboard','draft-order']) {
    pin(read('packages/dashboard/upstream/'+source+'.json').upstream.version, source)
  }
  for (const pkg of ['core','dashboard']) pin(read('packages/'+pkg+'/docs/release-manifest.json').medusaVersion, pkg+' docs')
  if (!includeLocks) return
  const verifyLock = file => pin(read(file).packages['node_modules/@medusajs/medusa']?.version, file)
  verifyLock('package-lock.json')
  for (const theme of ['manta','forge']) for (const scope of ['','-sales-desk','-approvals','-sales-desk-approvals']) {
    for (const target of ['','-backend']) verifyLock(cli+'/application/locks/'+theme+scope+target+'.json')
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const response = await fetch('https://registry.npmjs.org/@medusajs%2fmedusa/latest', {
    signal: AbortSignal.timeout(20000), redirect: 'error', cache: 'no-store'
  })
  assert(response.ok, 'Cannot verify Medusa latest on npm')
  const {name,version} = await response.json()
  assert.equal(name, '@medusajs/medusa')
  checkMedusa(version, file => JSON.parse(readFileSync(new URL('../'+file, import.meta.url))), !process.argv.includes('--before-locks'))
  console.log('Verified Medusa stable',version)
}
