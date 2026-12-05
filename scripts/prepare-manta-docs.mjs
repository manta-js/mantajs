import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile, lstat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const readJson = async file => JSON.parse(await readFile(file, 'utf8'))
const guides = await readJson(path.join(root, 'docs/manta-guides.json'))
const origin = 'https://37.agency'
const args = process.argv.slice(2)
const option = name => args[args.indexOf(name) + 1]
const runtimeSource = args.includes('--runtime-source') ? option('--runtime-source') : undefined
const medusaVersion = args.includes('--medusa-version') ? option('--medusa-version') : undefined
const docsRevision = Number(args.includes('--docs-revision') ? option('--docs-revision') : '1')
if (!/^[a-f0-9]{40}$/.test(runtimeSource ?? '') || !/^\d+\.\d+\.\d+$/.test(medusaVersion ?? '') || !Number.isSafeInteger(docsRevision) || docsRevision < 1) {
  throw Error('Provide --runtime-source <runtime SHA> --medusa-version <tested version> [--docs-revision <positive integer>]')
}
const parts = []
for (const entry of await readdir(path.join(root, 'packages'), { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const folder = path.join(root, 'packages', entry.name)
  let manifest
  try { manifest = await readJson(path.join(folder, 'docs/manifest.json')) } catch (error) {
    if (error.code === 'ENOENT') continue
    throw error
  }
  if (manifest.version !== 1) throw Error('Unsupported documentation manifest: ' + entry.name)
  const pkg = await readJson(path.join(folder, 'package.json'))
  if (!pkg.name.startsWith('@b2b/')) throw Error('Declare an explicit documentation module for ' + pkg.name)
  parts.push({ module: pkg.name.slice('@b2b/'.length), folder, pkg, manifest })
}
const modules = new Set(parts.map(part => part.module))
const moduleFor = page => page.module ?? (page.group === 'start' ? 'core' : page.group)
for (const guide of guides) if (!modules.has(moduleFor(guide))) throw Error('Unknown guide module: ' + moduleFor(guide))
async function listFiles(dir, relative = '') {
  const result = []
  for (const item of await readdir(path.join(dir, relative), { withFileTypes: true })) {
    const itemPath = path.join(relative, item.name)
    result.push(...(item.isDirectory() ? await listFiles(dir, itemPath) : [itemPath]))
  }
  return result.sort()
}
for (const { module, folder, pkg, manifest } of parts) {
  const base = origin + '/manta/releases/' + module + '/' + pkg.version + '/r' + docsRevision
  const entries = guides.filter(page => moduleFor(page) === module)
  const links = ['# Manta ' + module, '', '> Official documentation for ' + pkg.name + ' ' + pkg.version + '.', '',
    '- [Package reference](docs/index.md)', '- [Release manifest](docs/release-manifest.json)', '- [Matching web edition](' + base + '/llms.txt)', '']
  links.push('## Contract reference', '')
  for (const [section, file] of Object.entries(manifest.sections ?? {})) {
    if (typeof file !== 'string' || !/^docs\/[a-zA-Z0-9_./-]+\.md$/.test(file) || file.split('/').includes('..')) throw Error('Invalid documentation section path')
    await readFile(path.join(folder, file))
    links.push('- [' + section + '](' + file + ')')
  }
  links.push('')
  for (const locale of ['en', 'fr']) {
    links.push('## ' + (locale === 'fr' ? 'Guides en français' : 'English guides'), '')
    const dir = path.join(folder, 'docs', 'guides', locale)
    await mkdir(dir, { recursive: true })
    for (const guide of entries) {
      if (guide.sourcePath) {
        if (!/^docs\/[a-zA-Z0-9_./-]+\.md$/.test(guide.sourcePath) || guide.sourcePath.split('/').includes('..')) throw Error('Invalid guide source path')
        const markdown = await readFile(path.join(folder, guide.sourcePath), 'utf8')
        if (guide.markdown !== markdown) throw Error('Guide differs from package reference: ' + guide.slug)
        links.push('- [' + guide.title[locale] + ' — ' + (guide.contentLanguage ?? 'en') + '](' + guide.sourcePath + ')')
        continue
      }
      const lines = ['# ' + guide.title[locale], '', guide.summary[locale], '',
        pkg.name + ' ' + pkg.version + ' · r' + docsRevision + ' · Medusa ' + medusaVersion, '']
      for (const section of guide.sections) {
        lines.push('## ' + section.title[locale], '', ...section.body[locale], '')
        if (section.code) lines.push('```' + section.code.language, section.code.text, '```', '')
        if (section.image) {
          if (!/^[a-zA-Z0-9_-]+$/.test(section.image.name)) throw Error('Invalid documentation image name')
          const image = path.join(folder, 'docs/images', section.image.name + '.png')
          await readFile(image)
          lines.push('![' + section.image.alt[locale] + '](../../images/' + section.image.name + '.png)', '')
        }
      }
      lines.push('## ' + (locale === 'fr' ? 'Références' : 'References'), '')
      for (const reference of guide.references) {
        if (reference === 'dashboard' && module !== 'dashboard') {
          const dashboard = parts.find(part => part.module === 'dashboard')
          if (!dashboard) throw Error('Dashboard reference requires a documented edition')
          lines.push('- [dashboard](' + origin + '/manta/releases/dashboard/' + dashboard.pkg.version + '/r' + docsRevision + '/docs/index.md)')
        } else {
          if (!/^[a-zA-Z0-9_-]+$/.test(reference)) throw Error('Invalid documentation reference')
          lines.push('- [' + reference + '](../../' + (reference === 'dashboard' ? 'index' : reference) + '.md)')
        }
      }
      await writeFile(path.join(dir, guide.slug + '.md'), lines.join('\n') + '\n')
      links.push('- [' + guide.title[locale] + '](docs/guides/' + locale + '/' + guide.slug + '.md)')
    }
    links.push('')
  }
  await writeFile(path.join(folder, 'llms.txt'), links.join('\n'))
  const supportingFiles = []
  for (const name of ['README.md', 'LICENSE', 'LICENSE.md', 'LICENSE.txt', 'NOTICE', 'NOTICE.md', 'THIRD_PARTY_NOTICES.md']) {
    try {
      const info = await lstat(path.join(folder, name))
      if (!info.isFile()) throw Error('Documentation support must be a regular file: ' + name)
      supportingFiles.push(name)
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  const files = [...supportingFiles, 'AGENTS.md', 'llms.txt', ...await listFiles(folder, 'docs')]
    .filter(file => file !== 'docs/release-manifest.json')
  const hashes = {}
  for (const file of files) {
    hashes[file] = createHash('sha256').update(await readFile(path.join(folder, file))).digest('hex')
  }
  const metadata = {
    schemaVersion: 1,
    package: pkg.name,
    version: pkg.version,
    docsRevision,
    runtimeSource,
    medusaVersion,
    docsUrl: base + '/llms.txt',
    files: hashes,
  }
  await writeFile(path.join(folder, 'docs/release-manifest.json'), JSON.stringify(metadata, null, 2) + '\n')
}
