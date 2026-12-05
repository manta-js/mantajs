import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'

test('document editions keep each plugin guide, illustration and contract together', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'manta-docs-'))
  try {
    await mkdir(path.join(root, 'scripts'))
    await mkdir(path.join(root, 'docs'))
    await copyFile(new URL('../scripts/prepare-manta-docs.mjs', import.meta.url), path.join(root, 'scripts/prepare-manta-docs.mjs'))
    const guides = ['core', 'documents'].map(module => ({ slug: module, group: module,
      title: { en: module, fr: module }, summary: { en: 'Summary', fr: 'Résumé' },
      sections: [{ title: { en: 'Generate', fr: 'Générer' }, body: { en: ['Read the contract.'], fr: ['Lire le contrat.'] }, image: { name: 'example', alt: { en: 'Test fixture', fr: 'Fixture de test' } } }], references: ['index'] }))
    guides.push({ ...guides[1], slug: 'documents-reference', sourcePath: 'docs/index.md', markdown: '# documents\n', contentLanguage: 'en' })
    await writeFile(path.join(root, 'docs/manta-guides.json'), JSON.stringify(guides))
    for (const module of ['core', 'documents']) {
      const folder = path.join(root, 'packages', module)
      await mkdir(path.join(folder, 'docs/images'), { recursive: true })
      await writeFile(path.join(folder, 'package.json'), JSON.stringify({ name: '@b2b/' + module, version: '1.0.0' }))
      await writeFile(path.join(folder, 'AGENTS.md'), '# Read docs/index.md\n')
      await writeFile(path.join(folder, 'docs/manifest.json'), JSON.stringify({ version: 1, sections: { overview: 'docs/index.md', installation: 'docs/index.md' } }))
      await writeFile(path.join(folder, 'README.md'), '# Fixture quickstart\n\n[Reference](docs/index.md)\n')
      await writeFile(path.join(folder, 'LICENSE'), 'UNIT FIXTURE LICENCE\n')
      await writeFile(path.join(folder, 'docs/index.md'), '# ' + module + '\n')
      await writeFile(path.join(folder, 'docs/images/example.png'), 'unit fixture only')
    }
    const command = [path.join(root, 'scripts/prepare-manta-docs.mjs'), '--runtime-source', 'a'.repeat(40), '--medusa-version', '2.23.0']
    const run = spawnSync(process.execPath, command, { encoding: 'utf8' })
    assert.equal(run.status, 0, run.stderr)
    for (const module of ['core', 'documents']) {
      const folder = path.join(root, 'packages', module)
      const index = await readFile(path.join(folder, 'llms.txt'), 'utf8')
      assert.ok(index.includes('/manta/releases/' + module + '/1.0.0/r1/llms.txt'))
      assert.ok(index.includes('docs/guides/en/' + module + '.md'))
      assert.ok(index.includes('[overview](docs/index.md)'))
      assert.ok(index.includes('[installation](docs/index.md)'))
      assert.ok(!index.includes('docs/guides/en/' + (module === 'core' ? 'documents' : 'core') + '.md'))
      if (module === 'documents') assert.ok(!index.includes('docs/guides/en/documents-reference.md'))
      const markdown = await readFile(path.join(folder, 'docs/guides/fr/' + module + '.md'), 'utf8')
      assert.ok(markdown.includes('../../images/example.png'))
      const manifest = JSON.parse(await readFile(path.join(folder, 'docs/release-manifest.json'), 'utf8'))
      assert.ok(manifest.files['README.md'])
      assert.ok(manifest.files.LICENSE)
      for (const [file, hash] of Object.entries(manifest.files)) {
        assert.equal(createHash('sha256').update(await readFile(path.join(folder, file))).digest('hex'), hash)
      }
    }
    guides.push({ ...guides[0], group: 'missing' })
    await writeFile(path.join(root, 'docs/manta-guides.json'), JSON.stringify(guides))
    const refused = spawnSync(process.execPath, command, { encoding: 'utf8' })
    assert.notEqual(refused.status, 0)
    assert.match(refused.stderr, /Unknown guide module/)
  } finally { await rm(root, { recursive: true, force: true }) }
})
