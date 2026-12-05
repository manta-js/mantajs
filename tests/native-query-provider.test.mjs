import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
const consumer = process.env.NATIVE_QUERY_CONSUMER
const require = createRequire(consumer ? resolve(consumer, 'package.json') : import.meta.url)
const host = createRequire(require.resolve('@medusajs/dashboard'))
const nativeQuery = realpathSync(host.resolve('@tanstack/react-query'))
for (const [directory, name] of [['core', 'core'], ['dashboard', 'dashboard'], ['consignment', 'consignment']]) {
  test(`${name} shares the native Admin QueryClient provider module`, () => {
    const metadata = consumer ? require.resolve(`@b2b/${name}/package.json`) : fileURLToPath(new URL(`../packages/${directory}/package.json`, import.meta.url))
    const fromPlugin = createRequire(metadata)
    assert.equal(realpathSync(fromPlugin.resolve('@tanstack/react-query')), nativeQuery, 'separate physical copies lose the native Admin QueryClient context')
  })
}
for (const [directory, name] of [['core', 'core'], ['dashboard', 'dashboard']]) {
  for (const dependency of ['i18next', 'react-i18next', 'i18next-browser-languagedetector']) {
    test(`${name} shares the native Admin ${dependency} module`, () => {
      const metadata = consumer ? require.resolve(`@b2b/${name}/package.json`) : fileURLToPath(new URL(`../packages/${directory}/package.json`, import.meta.url))
      const fromPlugin = createRequire(metadata)
      assert.equal(realpathSync(fromPlugin.resolve(dependency)), realpathSync(host.resolve(dependency)), 'separate native translation instances leave eager commerce labels uninitialized')
    })
  }
}
test('commerce labels see the initialized native translation instance before rendering', async () => {
  const nativeI18n = host('i18next')
  await nativeI18n.init({ lng: 'en', resources: { en: { translation: { statuses: { scheduled: 'Scheduled' } } } } })
  const metadata = consumer ? require.resolve('@mantajs/core/package.json') : fileURLToPath(new URL('../packages/core/package.json', import.meta.url))
  const pluginI18n = createRequire(metadata)('i18next')
  assert.equal(pluginI18n.t('statuses.scheduled').toLowerCase(), 'scheduled')
})
