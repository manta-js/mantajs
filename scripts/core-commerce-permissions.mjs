// Read declarative native route metadata only. Never import or execute UI modules.
import fs from 'node:fs'
import path from 'node:path'
import {createRequire} from 'node:module'
const ts=createRequire(import.meta.url)('typescript')
const keys=new Set(['permissions','requireAll'])
const propertyName=node=>node && (ts.isIdentifier(node)||ts.isStringLiteral(node)) ? node.text : undefined
export function readCommercePermissions({dashboardRoot,draftSource,entries,draftScreens}) {
 const cache=new Map()
 function resolveFile(base) {
  const file=[base,base+'.ts',base+'.tsx',base+'.js',base+'.mjs',path.join(base,'index.ts'),path.join(base,'index.tsx')].find(p=>fs.existsSync(p)&&fs.statSync(p).isFile())
  if(!file)throw Error('Missing native metadata source: '+base)
  return file
 }
 function moduleAt(file) {
  file=resolveFile(file)
  if(cache.has(file))return cache.get(file)
  const ast=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true)
  const m={file,ast,vars:new Map(),imports:new Map(),exports:new Map(),stars:[]};cache.set(file,m)
  for(const s of ast.statements) {
   if(ts.isVariableStatement(s))for(const d of s.declarationList.declarations)if(ts.isIdentifier(d.name)) {
    m.vars.set(d.name.text,d.initializer)
    if(s.modifiers?.some(x=>x.kind===ts.SyntaxKind.ExportKeyword))m.exports.set(d.name.text,{name:d.name.text})
   }
   if(ts.isImportDeclaration(s)&&s.importClause?.namedBindings&&ts.isNamedImports(s.importClause.namedBindings))
    for(const n of s.importClause.namedBindings.elements)m.imports.set(n.name.text,{name:n.propertyName?.text??n.name.text,from:s.moduleSpecifier.text})
   if(ts.isExportDeclaration(s)) {
    if(s.exportClause&&ts.isNamedExports(s.exportClause))for(const n of s.exportClause.elements)m.exports.set(n.name.text,{name:n.propertyName?.text??n.name.text,from:s.moduleSpecifier?.text})
    else if(!s.exportClause&&s.moduleSpecifier)m.stars.push(s.moduleSpecifier.text)
   }
  }
  return m
 }
 function relative(m,spec) {
  if(!spec.startsWith('.'))throw Error('Non-relative native permission data import: '+spec)
  return moduleAt(path.resolve(path.dirname(m.file),spec))
 }
 function exported(m,name,seen=new Set()) {
  const token=m.file+':'+name;if(seen.has(token))throw Error('Cyclic native metadata: '+token)
  const next=new Set([...seen,token]), e=m.exports.get(name)
  if(e)return e.from?exported(relative(m,e.from),e.name,next):binding(m,e.name,next)
  for(const spec of m.stars) { const result=exported(relative(m,spec),name,next);if(result)return result }
 }
 function binding(m,name,seen) {
  if(m.vars.has(name))return {node:m.vars.get(name),m,seen}
  const i=m.imports.get(name);if(i)return exported(relative(m,i.from),i.name,seen)
  throw Error('Unknown native permission binding: '+m.file+':'+name)
 }
 function value(node,m,seen=new Set()) {
  if(!node)throw Error('Missing native permission initializer')
  if(ts.isStringLiteral(node))return node.text
  if(node.kind===ts.SyntaxKind.TrueKeyword)return true
  if(node.kind===ts.SyntaxKind.FalseKeyword)return false
  if(ts.isAsExpression(node)||ts.isSatisfiesExpression(node)||ts.isParenthesizedExpression(node))return value(node.expression,m,seen)
  if(ts.isIdentifier(node)) {const r=binding(m,node.text,seen);if(!r)throw Error('Unresolved native permission export');return value(r.node,r.m,r.seen)}
  if(ts.isArrayLiteralExpression(node))return node.elements.flatMap(n=>ts.isSpreadElement(n)?value(n.expression,m,seen):[value(n,m,seen)])
  if(ts.isObjectLiteralExpression(node)) {
   const out={}
   for(const p of node.properties) {
    if(ts.isSpreadAssignment(p))Object.assign(out,value(p.expression,m,seen))
    else if(keys.has(propertyName(p.name)))out[propertyName(p.name)]=value(ts.isShorthandPropertyAssignment(p)?p.name:p.initializer,m,seen)
   }
   return out
  }
  if(ts.isPropertyAccessExpression(node))return value(node.expression,m,seen)[node.name.text]
  if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='defineRouteConfig'&&node.arguments.length===1)return value(node.arguments[0],m,seen)
  throw Error('Non-declarative native permission metadata: '+m.file+': '+node.getText().slice(0,100))
 }
 function normalize(meta) {
  if(meta.permissions===undefined)return {}
  if(!Array.isArray(meta.permissions)||!meta.permissions.every(p=>typeof p==='string'))throw Error('Native permissions must be literal strings')
  if(meta.requireAll!==undefined&&typeof meta.requireAll!=='boolean')throw Error('Native requireAll must be boolean')
  return {permissions:meta.permissions,requireAll:meta.requireAll??true}
 }
 const out={}
 for(const [name,route] of Object.entries(entries)) {
  const m=moduleAt(path.join(dashboardRoot,'src/routes',route)), r=exported(m,'handle')
  out[name]=r?normalize(value(r.node,r.m,r.seen)):{}
 }
 const draft=moduleAt(draftSource)
 for(const [name,routePath] of Object.entries(draftScreens)) {
  const matches=[]
  function visit(n) {
   if(ts.isObjectLiteralExpression(n)) {
    const props=new Map(n.properties.filter(p=>ts.isPropertyAssignment(p)||ts.isShorthandPropertyAssignment(p)).map(p=>[propertyName(p.name),ts.isShorthandPropertyAssignment(p)?p.name:p.initializer]))
    if(props.has('Component')&&props.has('path')&&ts.isStringLiteral(props.get('path'))&&props.get('path').text===routePath)matches.push(props.get('handle'))
   }
   ts.forEachChild(n,visit)
  }
  visit(draft.ast)
  if(matches.length!==1)throw Error('Native Draft route metadata changed: '+routePath)
  out[name]=matches[0]?normalize(value(matches[0],draft)):{}
 }
 return out
}
