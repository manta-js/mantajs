// Read declarative native route metadata only. Never import or execute UI modules.
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { readNativeRoutePermissions } from './native-route-permissions.mts'

type Data = string | boolean | Data[] | { [key: string]: Data }
type Binding = { name: string; from?: string }
type Module = {
  file: string; ast: ts.SourceFile; vars: Map<string, ts.Expression | undefined>;
  imports: Map<string, Binding & { from: string }>; exports: Map<string, Binding>; stars: string[]
}
type Resolved = { node: ts.Expression | undefined; m: Module; seen: Set<string> }
type PermissionMetadata = { permissions?: string[]; requireAll?: boolean }
const keys = new Set(['permissions', 'requireAll'])
const propertyName = (node: ts.Node | undefined) => node && (ts.isIdentifier(node) || ts.isStringLiteral(node)) ? node.text : undefined
function record(data: Data): { [key: string]: Data } {
  if (typeof data !== 'object' || Array.isArray(data)) throw Error('Native metadata must be an object')
  return data
}
export function readCommercePermissions({ dashboardRoot, draftSource, entries, draftScreens }: {
  dashboardRoot: string; draftSource: string; entries: Record<string, string>; draftScreens: Record<string, string>
}): Record<string, PermissionMetadata> {
  const cache = new Map<string, Module>()
  function resolveFile(base: string): string {
    const file = [base, base + '.ts', base + '.tsx', base + '.js', base + '.mjs', path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find(p => fs.existsSync(p) && fs.statSync(p).isFile())
    if (!file) throw Error('Missing native metadata source: ' + base)
    return file
  }
  function specifier(node: ts.Expression): string {
    if (!ts.isStringLiteral(node)) throw Error('Native module specifier must be a string')
    return node.text
  }
  function moduleAt(input: string): Module {
    const file = resolveFile(input), cached = cache.get(file)
    if (cached) return cached
    const ast = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
    const m: Module = { file, ast, vars: new Map(), imports: new Map(), exports: new Map(), stars: [] }
    cache.set(file, m)
    for (const s of ast.statements) {
      if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) {
        m.vars.set(d.name.text, d.initializer)
        if (s.modifiers?.some(x => x.kind === ts.SyntaxKind.ExportKeyword)) m.exports.set(d.name.text, { name: d.name.text })
      }
      if (ts.isImportDeclaration(s) && s.importClause?.namedBindings && ts.isNamedImports(s.importClause.namedBindings))
        for (const n of s.importClause.namedBindings.elements) m.imports.set(n.name.text, { name: n.propertyName?.text ?? n.name.text, from: specifier(s.moduleSpecifier) })
      if (ts.isExportDeclaration(s)) {
        if (s.exportClause && ts.isNamedExports(s.exportClause)) for (const n of s.exportClause.elements) m.exports.set(n.name.text, { name: n.propertyName?.text ?? n.name.text, from: s.moduleSpecifier ? specifier(s.moduleSpecifier) : undefined })
        else if (!s.exportClause && s.moduleSpecifier) m.stars.push(specifier(s.moduleSpecifier))
      }
    }
    return m
  }
  function relative(m: Module, spec: string): Module {
    if (!spec.startsWith('.')) throw Error('Non-relative native permission data import: ' + spec)
    return moduleAt(path.resolve(path.dirname(m.file), spec))
  }
  function exported(m: Module, name: string, seen = new Set<string>()): Resolved | undefined {
    const token = m.file + ':' + name
    if (seen.has(token)) throw Error('Cyclic native metadata: ' + token)
    const next = new Set([...seen, token]), e = m.exports.get(name)
    if (e) return e.from ? exported(relative(m, e.from), e.name, next) : binding(m, e.name, next)
    for (const spec of m.stars) { const result = exported(relative(m, spec), name, next); if (result) return result }
    return undefined
  }
  function binding(m: Module, name: string, seen: Set<string>): Resolved | undefined {
    if (m.vars.has(name)) return { node: m.vars.get(name), m, seen }
    const i = m.imports.get(name)
    if (i) return exported(relative(m, i.from), i.name, seen)
    throw Error('Unknown native permission binding: ' + m.file + ':' + name)
  }
  function value(node: ts.Expression | undefined, m: Module, seen = new Set<string>()): Data {
    if (!node) throw Error('Missing native permission initializer')
    if (ts.isStringLiteral(node)) return node.text
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false
    if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) return value(node.expression, m, seen)
    if (ts.isIdentifier(node)) {
      const r = binding(m, node.text, seen)
      if (!r) throw Error('Unresolved native permission export')
      return value(r.node, r.m, r.seen)
    }
    if (ts.isArrayLiteralExpression(node)) return node.elements.flatMap(n => {
      if (!ts.isSpreadElement(n)) return [value(n, m, seen)]
      const values = value(n.expression, m, seen)
      if (!Array.isArray(values)) throw Error('Native metadata array spread must be an array')
      return values
    })
    if (ts.isObjectLiteralExpression(node)) {
      const out: { [key: string]: Data } = {}
      for (const p of node.properties) {
        if (ts.isSpreadAssignment(p)) Object.assign(out, record(value(p.expression, m, seen)))
        else if (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) {
          const key = propertyName(p.name)
          if (key && keys.has(key)) out[key] = value(ts.isShorthandPropertyAssignment(p) ? p.name : p.initializer, m, seen)
        }
      }
      return out
    }
    if (ts.isPropertyAccessExpression(node)) {
      const found = record(value(node.expression, m, seen))[node.name.text]
      if (found === undefined) throw Error('Missing native permission property: ' + node.name.text)
      return found
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'defineRouteConfig' && node.arguments.length === 1) return value(node.arguments[0], m, seen)
    throw Error('Non-declarative native permission metadata: ' + m.file + ': ' + node.getText().slice(0, 100))
  }
  function normalize(data: Data): PermissionMetadata {
    const meta = record(data)
    if (meta.permissions === undefined) return {}
    if (!Array.isArray(meta.permissions) || !meta.permissions.every((p): p is string => typeof p === 'string')) throw Error('Native permissions must be literal strings')
    if (meta.requireAll !== undefined && typeof meta.requireAll !== 'boolean') throw Error('Native requireAll must be boolean')
    return { permissions: meta.permissions, requireAll: meta.requireAll ?? true }
  }
  const out: Record<string, PermissionMetadata> = {}
  const nativeRoutes = readNativeRoutePermissions(dashboardRoot, Object.values(entries))
  for (const [name, route] of Object.entries(entries)) {
    const m = moduleAt(path.join(dashboardRoot, 'src/routes', route)), r = exported(m, 'handle')
    out[name] = r ? normalize(value(r.node, r.m, r.seen)) : nativeRoutes.get(route) ?? {}
  }
  const draft = moduleAt(draftSource)
  for (const [name, routePath] of Object.entries(draftScreens)) {
    const matches: (ts.Expression | undefined)[] = []
    function visit(n: ts.Node): void {
      if (ts.isObjectLiteralExpression(n)) {
        const props = new Map(n.properties.filter(p => ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)).map(p => [propertyName(p.name), ts.isShorthandPropertyAssignment(p) ? p.name : p.initializer]))
        const route = props.get('path')
        if (props.has('Component') && route && ts.isStringLiteral(route) && route.text === routePath) matches.push(props.get('handle'))
      }
      ts.forEachChild(n, visit)
    }
    visit(draft.ast)
    if (matches.length !== 1) throw Error('Native Draft route metadata changed: ' + routePath)
    out[name] = matches[0] ? normalize(value(matches[0], draft)) : {}
  }
  return out
}
