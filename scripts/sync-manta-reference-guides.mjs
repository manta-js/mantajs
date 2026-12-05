import { readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const json = async file => JSON.parse(await readFile(file, 'utf8'))
const sections = {
  overview: ['Scope and responsibilities', 'Périmètre et responsabilités'],
  installation: ['Installation and configuration', 'Installation et configuration'],
  data: ['Data and invariants', 'Données et invariants'],
  api: ['HTTP API and effects', 'API HTTP et effets'],
  extensions: ['Public extensions', 'Extensions publiques'],
  'use-cases': ['Integration recipes', 'Recettes d’intégration'],
  security: ['Security and authorization', 'Sécurité et autorisations'],
  operations: ['Operations and recovery', 'Exploitation et reprise'],
  compatibility: ['Compatibility and qualification', 'Compatibilité et qualification'],
  release: ['Release and support', 'Version et support'],
}
// Source language is editorial metadata, never inferred from the selected UI locale.
const modules = {
  core: { name: 'Core', language: 'fr', pages: { 'docs/api-route-inventory.md': 'en', 'docs/segmentation.md': 'en' } },
  dashboard: { name: 'Dashboard', language: 'en' },
  'proposition-management': { name: 'Proposition Management engine', language: 'fr', pages: { 'docs/documents.md': 'en', 'docs/compatibility.md': 'en', 'docs/api-route-inventory.md': 'en', 'docs/reference.md': 'en' } },
  'company-payment-options': { name: 'Company Payment Options', language: 'en' },
  'bank-transfer': { name: 'Bank Transfer', language: 'en' },
  consignment: { name: 'Consignment', language: 'en' },
  documents: { name: 'Documents', language: 'en' },
  'purchase-rules': { name: 'Purchase Rules', language: 'en' },
  quotation: { name: 'Quotation', language: 'en' },
  'sales-proposals': { name: 'Sales Proposals', language: 'en' },
  'weight-shipping': { name: 'Weight Shipping', language: 'en' },
}
const additionalPages = {
  index: ['Documentation entry point', 'Point d’entrée documentaire'],
  documents: ['Published offer documents', 'Documents des offres publiées'],
  delivery: ['Published offer notifications and printing', 'Notification et impression des offres publiées'],
  'api-route-inventory': ['HTTP route inventory', 'Inventaire des routes HTTP'],
  reference: ['Historical technical reference', 'Référence technique historique'],
  adoption: ['Adoption decision and boundaries', 'Décision d’adoption et limites'],
  agents: ['Agent integration entry point', 'Point d’entrée pour les agents intégrateurs'],
  'integration-recipes': ['Integration paths', 'Parcours d’intégration'],
  'native-api': ['Delegated native contracts', 'Contrats natifs délégués'],
  routes: ['Delivered route reference', 'Référence des routes livrées'],
  verification: ['Historical technical baseline', 'Baseline technique historique'],
  segmentation: ['Native Admin B2C and B2B segmentation', 'Segmentation B2C et B2B de l’Admin natif'],
  'dashboard-guide': ['Dashboard configuration guide', 'Guide de configuration du Dashboard'],
}
const target = path.join(root, 'docs/manta-guides.json')
const existing = await json(target)
const guides = existing.filter(page => !page.sourcePath)
const references = []
const found = new Set()
for (const entry of (await readdir(path.join(root, 'packages'), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
  if (!entry.isDirectory()) continue
  const folder = path.join(root, 'packages', entry.name)
  let manifest
  try { manifest = await json(path.join(folder, 'docs/manifest.json')) } catch (error) {
    if (error.code === 'ENOENT') continue
    throw error
  }
  if (manifest.version !== 1) throw Error('Unsupported documentation manifest: ' + entry.name)
  const pkg = await json(path.join(folder, 'package.json'))
  const module = pkg.name?.replace(/^@mantajs\//, '').replace(/^@b2b\//, '')
  const metadata = modules[module]
  if ((!pkg.name?.startsWith('@b2b/') && !['@mantajs/core', '@mantajs/dashboard'].includes(pkg.name)) || !metadata || found.has(module)) throw Error('Unknown or duplicate documentation module: ' + pkg.name)
  found.add(module)
  const pages = new Map()
  const docsRoot = await realpath(path.join(folder, 'docs'))
  const packageRoot = await realpath(folder)
  async function addPage(sourcePath, key, labels) {
    if (typeof sourcePath !== 'string' || !/^docs\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.md$/.test(sourcePath)) throw Error('Unsafe documentation path: ' + sourcePath)
    const actual = await realpath(path.join(folder, sourcePath))
    if (!docsRoot.startsWith(packageRoot + path.sep) || !actual.startsWith(docsRoot + path.sep)) throw Error('Unsafe documentation path: ' + sourcePath)
    if (pages.has(sourcePath)) {
      if (key) pages.get(sourcePath).referenceSections.push(key)
      return
    }
    const markdown = await readFile(actual, 'utf8')
    const basename = path.posix.basename(sourcePath, '.md')
    const heading = markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? basename
    const [en, fr] = labels ?? additionalPages[basename] ?? ['Additional reference: ' + heading, 'Référence complémentaire : ' + heading]
    const contentLanguage = metadata.pages?.[sourcePath] ?? metadata.language
    const sourceNotice = contentLanguage === 'fr'
      ? { en: 'Source in French', fr: 'Source en français' }
      : { en: 'Source in English', fr: 'Source en anglais' }
    if (module === 'proposition-management' && sourcePath === 'docs/delivery.md') {
      sourceNotice.en += ', with an English section on transactional templates'
      sourceNotice.fr += ', avec une section anglaise sur les templates transactionnels'
    }
    const page = { slug: module + '-' + (key ?? basename) + '-reference', group: module, module,
      title: { en: metadata.name + ' — ' + en, fr: metadata.name + ' — ' + fr },
      summary: {
        en: en + ' for ' + pkg.name + '. ' + sourceNotice.en + '; exact shipped text, without an equivalent translation or additional qualification claim.',
        fr: fr + ' pour ' + pkg.name + '. ' + sourceNotice.fr + ' ; texte embarqué exact, sans traduction équivalente ni qualification supplémentaire revendiquée.',
      },
      sections: [], references: [], sourcePath, contentLanguage,
      markdown, referenceSections: key ? [key] : [],
    }
    pages.set(sourcePath, page)
    references.push(page)
  }
  // Manifest keys keep their existing URLs, including pages shared by several sections.
  for (const key of Object.keys(sections)) {
    const sourcePath = manifest.sections?.[key]
    if (sourcePath === undefined) throw Error('Missing documentation section: ' + module + '/' + key)
    await addPage(sourcePath, key, sections[key])
  }
  // Only direct public Markdown pages: never walk generated docs/guides or deep archives.
  for (const page of (await readdir(path.join(folder, 'docs'), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    if ((page.isFile() || page.isSymbolicLink()) && page.name.endsWith('.md')) {
      await addPage('docs/' + page.name)
    }
  }
}
for (const module of Object.keys(modules)) if (!found.has(module)) throw Error('Missing documentation module: ' + module)
const output = [...guides, ...references]
if (new Set(output.map(page => page.slug)).size !== output.length) throw Error('Duplicate guide slug')
await writeFile(target, JSON.stringify(output, null, 2) + '\n')
console.log('Synced ' + references.length + ' source references across ' + found.size + ' modules; preserved ' + guides.length + ' editorial guides.')
