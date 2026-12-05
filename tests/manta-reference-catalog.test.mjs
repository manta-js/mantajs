import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, mkdir, readFile, writeFile, copyFile, rm, symlink, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

const sections = ['overview', 'installation', 'data', 'api', 'extensions', 'use-cases', 'security', 'operations', 'compatibility', 'release']
test('reference sync preserves guides, exact Markdown and stable deduplicated module references; rejects unsafe manifests', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'manta-catalog-'))
  try {
    await mkdir(path.join(root, 'scripts')); await mkdir(path.join(root, 'docs'))
    await copyFile(new URL('../scripts/sync-manta-reference-guides.mjs', import.meta.url), path.join(root, 'scripts/sync-manta-reference-guides.mjs'))
    const legacy = { slug: 'start', group: 'start', title: { en: 'Start', fr: 'Début' }, sections: [], references: [] }
    await writeFile(path.join(root, 'docs/manta-guides.json'), JSON.stringify([legacy]))
    const modules = ['core', 'dashboard', 'proposition-management', 'company-payment-options', 'bank-transfer', 'consignment', 'documents', 'purchase-rules', 'quotation', 'sales-proposals', 'weight-shipping']
    for (const module of modules) {
      const folder = path.join(root, 'packages', module)
      await mkdir(path.join(folder, 'docs'), { recursive: true })
      await writeFile(path.join(folder, 'package.json'), JSON.stringify({ name: '@b2b/' + module }))
      await writeFile(path.join(folder, 'docs/manifest.json'), JSON.stringify({ version: 1, sections: Object.fromEntries(sections.map(key => [key, 'docs/index.md'])) }))
      await writeFile(path.join(folder, 'docs/index.md'), '# ' + module + '\r\n\r\nExact source é.\r\n')
    }
    const engineDocs = path.join(root, 'packages/proposition-management/docs')
    for (const file of ['documents', 'delivery', 'api-route-inventory']) {
      await writeFile(path.join(engineDocs, file + '.md'), '# ' + file + '\r\n\r\nExtra source é.\r\n')
    }
    await mkdir(path.join(engineDocs, 'guides/en'), { recursive: true })
    await writeFile(path.join(engineDocs, 'guides/en/generated.md'), '# Ignore generated guide')
    await writeFile(path.join(engineDocs, 'not-a-page.txt'), 'Ignore non-Markdown')
    const run = () => spawnSync(process.execPath, [path.join(root, 'scripts/sync-manta-reference-guides.mjs')], { encoding: 'utf8' })
    let result = run(); assert.equal(result.status, 0, result.stderr)
    const first = await readFile(path.join(root, 'docs/manta-guides.json'), 'utf8')
    const catalog = JSON.parse(first)
    assert.deepEqual(catalog[0], legacy)
    assert.equal(catalog.length, 15)
    for (const module of modules) {
      const page = catalog.find(entry => entry.module === module)
      assert.equal(page.slug, module + '-overview-reference')
      assert.equal(page.sourcePath, 'docs/index.md')
      assert.equal(page.markdown, '# ' + module + '\r\n\r\nExact source é.\r\n')
      assert.equal(page.contentLanguage, ['core', 'proposition-management'].includes(module) ? 'fr' : 'en')
      assert.deepEqual(page.referenceSections, sections)
      assert.ok(page.title.en && page.title.fr && page.summary.en && page.summary.fr)
    }
    for (const file of ['documents', 'delivery', 'api-route-inventory']) {
      const page = catalog.find(entry => entry.slug === 'proposition-management-' + file + '-reference')
      assert.equal(page.sourcePath, 'docs/' + file + '.md')
      assert.equal(page.markdown, '# ' + file + '\r\n\r\nExtra source é.\r\n')
      assert.equal(page.contentLanguage, file === 'delivery' ? 'fr' : 'en')
      assert.deepEqual(page.referenceSections, [])
    }
    assert.equal(catalog.filter(page => page.sourcePath === 'docs/index.md').length, 11)
    assert.ok(!catalog.some(page => page.sourcePath?.includes('guides/')))
    assert.equal(run().status, 0)
    assert.equal(await readFile(path.join(root, 'docs/manta-guides.json'), 'utf8'), first)
    const manifestPath = path.join(root, 'packages/core/docs/manifest.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    for (const bad of ['../secret.md', 'docs/../secret.md', 'docs/nested/../../secret.md', '/tmp/secret.md']) {
      manifest.sections.api = bad; await writeFile(manifestPath, JSON.stringify(manifest))
      result = run(); assert.notEqual(result.status, 0); assert.match(result.stderr, /Unsafe documentation path/)
      assert.equal(await readFile(path.join(root, 'docs/manta-guides.json'), 'utf8'), first)
    }
    manifest.sections.api = 'docs/escape.md'
    await symlink(path.join(root, 'docs/manta-guides.json'), path.join(root, 'packages/core/docs/escape.md'))
    await writeFile(manifestPath, JSON.stringify(manifest)); assert.notEqual(run().status, 0)
    manifest.sections.api = 'docs/index.md'; delete manifest.sections.security
    await writeFile(manifestPath, JSON.stringify(manifest)); assert.match(run().stderr, /Missing documentation section/)
    manifest.sections.security = 'docs/index.md'
    await writeFile(manifestPath, JSON.stringify(manifest))
    await rm(path.join(root, 'packages/core/docs/escape.md'))
    await symlink(path.join(root, 'docs/manta-guides.json'), path.join(engineDocs, 'outside.md'))
    assert.match(run().stderr, /Unsafe documentation path/)
    await rm(path.join(engineDocs, 'outside.md'))
    await writeFile(path.join(engineDocs, 'unsafe page.md'), '# Unsafe filename')
    assert.match(run().stderr, /Unsafe documentation path/)
    await rm(path.join(engineDocs, 'unsafe page.md'))
    manifest.version = 2
    await writeFile(manifestPath, JSON.stringify(manifest)); assert.match(run().stderr, /Unsupported documentation manifest/)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('shipped suite catalog covers every public root page and local source-document link without translating bytes', async t => {
  const root = new URL('../', import.meta.url)
  const catalog = JSON.parse(await readFile(new URL('docs/manta-guides.json', root), 'utf8'))
  const editorial = catalog.filter(page => !page.sourcePath)
  // Legacy guide URLs and their real illustrations survive source synchronization.
  assert.deepEqual(editorial.map(page => page.slug), ['start', 'core', 'offers', 'api', 'extensions', 'dashboard', 'dashboard-install'])
  for (const page of editorial) assert.ok(page.slug && page.sections.length)
  const references = catalog.filter(page => page.sourcePath)
  let expectedCount = 0
  let coveredLocalLinks = 0
  const seen = new Set()
  for (const folder of await readdir(new URL('packages/', root))) {
    const pkg = JSON.parse(await readFile(new URL('packages/' + folder + '/package.json', root), 'utf8'))
    const module = pkg.name.slice('@b2b/'.length)
    const pages = references.filter(page => page.module === module)
    const docsUrl = new URL('packages/' + folder + '/docs/', root)
    const manifest = JSON.parse(await readFile(new URL('manifest.json', docsUrl), 'utf8'))
    const rootPages = (await readdir(docsUrl, { withFileTypes: true }))
      .filter(entry => (entry.isFile() || entry.isSymbolicLink()) && entry.name.endsWith('.md'))
      .map(entry => 'docs/' + entry.name)
    const expectedPaths = new Set([...rootPages, ...Object.values(manifest.sections)])
    expectedCount += expectedPaths.size
    assert.equal(pages.length, expectedPaths.size, module)
    assert.deepEqual(new Set(pages.map(page => page.sourcePath)), expectedPaths)
    assert.equal(pages.filter(page => page.referenceSections.length).length, 10, module)
    for (const [key, source] of Object.entries(manifest.sections)) {
      assert.equal(pages.find(page => page.sourcePath === source).slug, module + '-' + key + '-reference')
    }
    assert.deepEqual(new Set(pages.flatMap(page => page.referenceSections)), new Set(sections))
    for (const page of pages) {
      assert.deepEqual(Buffer.from(page.markdown, 'utf8'), await readFile(new URL('packages/' + folder + '/' + page.sourcePath, root)))
      assert.ok(['en', 'fr'].includes(page.contentLanguage))
      assert.ok(!seen.has(page.slug)); seen.add(page.slug)
      for (const [, href] of page.markdown.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
        if (/^(?:[a-z]+:|#|\/)/i.test(href)) continue
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(page.sourcePath), href.split(/[?#]/)[0]))
        if (!/^docs\/[^/]+\.md$/.test(target) || !expectedPaths.has(target)) continue
        assert.equal(pages.filter(candidate => candidate.sourcePath === target).length, 1, page.slug + ' → ' + href)
        coveredLocalLinks++
      }
    }
  }
  assert.equal(references.length, expectedCount)
  assert.ok(expectedCount > 110)
  assert.ok(coveredLocalLinks > 0)
  t.diagnostic(expectedCount + ' unique reference pages; 110 manifest pages; ' + (expectedCount - 110) + ' additional root pages; ' + coveredLocalLinks + ' local source-document links have a unique catalog target')
  for (const file of ['documents', 'delivery']) {
    assert.ok(references.some(page => page.module === 'proposition-management' && page.sourcePath === 'docs/' + file + '.md'))
  }
})
