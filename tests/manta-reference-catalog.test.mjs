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

test('every package ships its embedded reference sections and resolvable local source-document links', async t => {
  const root = new URL('../', import.meta.url)
  const { createHash } = await import('node:crypto')
  const { fileURLToPath } = await import('node:url')
  const { realpath, stat } = await import('node:fs/promises')
  let packages = 0, pages = 0, localLinks = 0
  async function markdownFiles(directory) {
    const found = []
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name)
      if (entry.isDirectory()) found.push(...await markdownFiles(target))
      else if (entry.isFile() && entry.name.endsWith('.md')) found.push(target)
    }
    return found
  }
  for (const folder of await readdir(new URL('packages/', root), { withFileTypes: true })) {
    if (!folder.isDirectory()) continue
    const packageRoot = path.resolve(fileURLToPath(new URL('packages/' + folder.name + '/', root)))
    const pkg = JSON.parse(await readFile(path.join(packageRoot, 'package.json'), 'utf8'))
    if (pkg.private) continue
    packages++
    assert.ok(pkg.files.includes('docs'), pkg.name + ' must distribute its references')
    const manifest = JSON.parse(await readFile(path.join(packageRoot, 'docs/manifest.json'), 'utf8'))
    assert.equal(manifest.version, 1, pkg.name)
    assert.deepEqual(new Set(Object.keys(manifest.sections)), new Set(sections), pkg.name)
    const release = JSON.parse(await readFile(path.join(packageRoot, 'docs/release-manifest.json'), 'utf8'))
    assert.equal(release.schemaVersion, 1, pkg.name)
    assert.equal(release.package, pkg.name)
    assert.equal(release.version, pkg.version)
    assert.match(release.runtimeSource, /^[0-9a-f]{40}$/)
    for (const target of Object.values(manifest.sections)) {
      assert.match(target, /^docs\/[A-Za-z0-9_./-]+\.md$/)
      assert.ok(!target.split('/').includes('..'))
      const bytes = await readFile(path.join(packageRoot, target))
      assert.ok(bytes.length > 0, pkg.name + ': ' + target)
      assert.equal(createHash('sha256').update(bytes).digest('hex'), release.files[target], pkg.name + ': sealed source ' + target)
    }
    const docs = await markdownFiles(path.join(packageRoot, 'docs'))
    assert.ok(docs.length >= sections.length, pkg.name)
    for (const file of docs) {
      pages++
      const markdown = (await readFile(file, 'utf8')).replace(/```[\s\S]*?```/g, '')
      for (const [, href] of markdown.matchAll(/!?\[[^\]\n]*\]\(([^)\s]+)\)/g)) {
        if (/^(?:[a-z][a-z0-9+.-]*:|#|\/)/i.test(href)) continue
        const relative = href.split(/[?#]/)[0]
        if (!relative) continue
        const target = path.resolve(path.dirname(file), relative)
        const actual = await realpath(target)
        assert.ok(actual.startsWith(packageRoot + path.sep), pkg.name + ': local link escapes package: ' + href)
        // Read actual distributed source bytes, rather than a second website catalog.
        const info = await stat(actual)
        assert.ok(info.isFile() || info.isDirectory(), pkg.name + ': ' + href)
        if (info.isFile()) assert.ok((await readFile(actual)).length > 0, pkg.name + ': ' + href)
        localLinks++
      }
    }
  }
  assert.ok(packages > 0 && pages > 0 && localLinks > 0)
  t.diagnostic(packages + ' public packages; ' + pages + ' embedded reference pages; ' + localLinks + ' resolvable local source-document links')
})
