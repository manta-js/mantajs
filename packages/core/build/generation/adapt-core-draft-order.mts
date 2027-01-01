import path from 'node:path'

const spaceHooks = ['useCommerceSpace', 'useSpacePath', 'commerceSpaceOfRequest']
const companyHooks = ['useSpaceDraftColumns', 'useSpaceDraftCreatePage']
const nativeHooks = new Set(['useDate', 'usePermissions', 'PermissionGuard', 'useRegisterPermissions', 'useRequiredPermissions', 'PermissionsProvider', 'PermissionsRequirement'])
function replaceOnce(source: string, before: string, after: string, label: string) {
  if (source.split(before).length !== 2) throw Error(`Core Draft ${label} insertion changed; review native source`)
  return source.replace(before, after)
}
export function adaptCoreDraftSource(source: string) {
  let out = replaceOnce(source, 'const columns = useColumns$1();', 'const columns = useSpaceDraftColumns(useColumns$1());', 'columns')
  out = replaceOnce(out, 'Component: Create,', 'Component: CoreCreate,', 'create route')
  out = replaceOnce(out, 'var CreateForm = () => {', `const CoreCreate = () => {\n  const Page = useSpaceDraftCreatePage(Create);\n  return jsx(Page, {});\n};\nvar CreateForm = () => {`, 'create view')
  out = replaceOnce(out, 'className: clx("flex-1 px-2 py-1 bg-transparent txt-compact-small text-ui-fg-base outline-hidden', 'className: clx("min-w-0 flex-1 px-2 py-1 bg-transparent txt-compact-small text-ui-fg-base outline-hidden', 'quantity width')
  if ([...out.matchAll(/import \{ ([^}]+) \} from "@medusajs\/dashboard\/hooks";/g)].length !== 1) throw Error('Native hooks import changed')
  return out.replace(/import \{ ([^}]+) \} from "@medusajs\/dashboard\/hooks";/, (_match: string, names: string) => {
    const imported = names.split(',').map(name => name.trim())
    if (!spaceHooks.every(name => imported.includes(name)) || !['usePermissions', 'PermissionGuard'].every(name => imported.includes(name))) throw Error('Native permission and space imports required')
    return `import { ${[...imported, ...companyHooks].join(', ')} } from "@medusajs/dashboard/hooks";`
  })
}
export function rewriteCoreDraftHooks(source: string, native: string, core: string) {
  return source.replace(/import \{ ([^}]+) \} from "@medusajs\/dashboard\/hooks";/g, (_match: string, names: string) => {
    const imported = names.split(',').map(name => name.trim())
    const publicHooks = imported.filter(name => !spaceHooks.includes(name) && !companyHooks.includes(name))
    if (publicHooks.some(name => !nativeHooks.has(name))) throw Error('Unknown native Dashboard hook; review export')
    return [
      publicHooks.length ? `import { ${publicHooks.join(', ')} } from "@medusajs/dashboard/hooks";` : '',
      `import { ${spaceHooks.join(', ')} } from ${JSON.stringify(path.join(native, 'providers/commerce-space-provider'))};`,
      `import { useSpaceDraftColumns } from ${JSON.stringify(path.join(core, 'use-space-draft-columns.tsx.source'))};`,
      `import { useSpaceDraftCreatePage } from ${JSON.stringify(path.join(core, 'company-draft-create-form.tsx.source'))};`,
    ].filter(Boolean).join('\n')
  })
}
export function assertCoreDashboardHooks(source: string) {
  for (const match of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']@medusajs\/dashboard\/hooks["']/g)) {
    for (const name of match[1].split(',').map(name => name.trim().split(/\s+as\s+/)[0])) {
      if (!nativeHooks.has(name)) throw Error(`Core must own fork-only Dashboard hook ${name}`)
    }
  }
}

