// Check project-owned declaration bodies even when upstream tsconfig skips libraries.
const fs = require("node:fs")
const path = require("node:path")
const ts = require("typescript")
const root = path.resolve(__dirname, "..")
const config = ts.readConfigFile(path.join(root, "tsconfig.json"), ts.sys.readFile)
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"))
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
const discover = directory => fs.existsSync(directory) ? fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
  const file = path.join(directory, entry.name)
  return entry.isDirectory() ? discover(file) : entry.isFile() && file.endsWith(".d.ts") ? [file] : []
}) : []
const generated = path.join(root, ".medusa/types")
const declarations = [...discover(path.join(root, "src")), ...discover(generated), ...discover(path.join(root, "vendor/medusa-cloud-types"))]
for (const name of ["index.d.ts", "augmentation-refs.d.ts", "modules-bindings.d.ts", "query-entry-points.d.ts"]) {
  if (!declarations.includes(path.join(generated, name))) {
    console.error("Generated Medusa declaration missing: " + name + "; run backend build first.")
    process.exit(1)
  }
}
const suppressions = declarations.filter(file => /@ts-(?:ignore|nocheck|expect-error)\b/.test(fs.readFileSync(file, "utf8")))
if (suppressions.length) {
  console.error("Review required for local declaration suppressions: " + suppressions.map(file => path.relative(root, file)).join(", "))
  process.exit(1)
}
const program = ts.createProgram([...new Set([...parsed.fileNames, ...declarations])], { ...parsed.options, noEmit: true, incremental: false, skipLibCheck: false, skipDefaultLibCheck: false, allowJs: false })
const diagnostics = [...parsed.errors]
for (const file of declarations) {
  const source = program.getSourceFile(file)
  if (!source) throw new Error("Declaration absent from compiler program: " + file)
  diagnostics.push(...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source))
}
const errors = diagnostics.filter(item => item.category === ts.DiagnosticCategory.Error)
console.log(JSON.stringify({ scope: "Project-owned declaration bodies; dependency declarations are outside this separate gate", typescript: ts.version, skipLibCheck: false, files: declarations.map(file => path.relative(root, file)), errors: errors.length }))
if (errors.length) {
  console.error(ts.formatDiagnosticsWithColorAndContext(errors, { getCurrentDirectory: () => root, getCanonicalFileName: file => file, getNewLine: () => "\n" }))
  process.exit(1)
}
const checker = program.getTypeChecker()
const bindings = program.getSourceFile(path.join(generated, "modules-bindings.d.ts"))
const cloudImport = bindings?.statements.find(statement => ts.isImportDeclaration(statement) && statement.moduleSpecifier.text === "../../vendor/medusa-cloud-types/modules/cloud")
if (!cloudImport?.importClause?.name) throw new Error("Expected generated typed native Cloud import is missing")
const candidates = []
function visit(node) {
  if (ts.isPropertySignature(node) && node.name.getText(bindings).replace(/["']/g, "") === "cloud" && node.type && ts.isTypeReferenceNode(node.type) && node.type.typeName.getText(bindings) === "InstanceType") candidates.push(node.type)
  ts.forEachChild(node, visit)
}
visit(bindings)
if (candidates.length !== 1 || candidates[0].typeArguments?.length !== 1 || !ts.isIndexedAccessTypeNode(candidates[0].typeArguments[0])) throw new Error("Expected unique concrete generated Cloud binding")
// Resolve the actual typeof/InstanceType nodes consumed by ModuleImplementations.
// Inspect the generated type expressions rather than the import declaration name.
const reference = candidates[0].typeArguments[0]
let target = reference.objectType
while (ts.isParenthesizedTypeNode(target)) target = target.type
if (!ts.isTypeQueryNode(target) || target.exprName.getText(bindings) !== cloudImport.importClause.name.text || !ts.isLiteralTypeNode(reference.indexType) || !ts.isStringLiteral(reference.indexType.literal) || reference.indexType.literal.text !== "service") throw new Error("Generated Cloud binding must use its imported native service")
const serviceType = checker.getTypeFromTypeNode(candidates[0].typeArguments[0])
const instance = checker.getTypeFromTypeNode(candidates[0])
const unsafe = type => !type || Boolean(type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown))
if (unsafe(serviceType) || !serviceType.getConstructSignatures().length || unsafe(instance)) throw new Error("Native Cloud binding must resolve to a concrete constructor and instance")
for (const signature of serviceType.getConstructSignatures()) {
  const constructed = checker.getReturnTypeOfSignature(signature)
  if (unsafe(constructed) || !checker.isTypeAssignableTo(constructed, instance) || !checker.isTypeAssignableTo(instance, constructed)) throw new Error("Native Cloud constructor must match its generated instance binding")
}
const member = instance.getProperty("listAnnouncements")
if (!member) throw new Error("Native Cloud instance must retain its announcement API")
const memberType = checker.getTypeOfSymbolAtLocation(member, candidates[0])
if (unsafe(memberType) || !memberType.getCallSignatures().length) throw new Error("Native Cloud announcement API must be callable and concrete")
for (const call of memberType.getCallSignatures()) {
  const result = checker.getAwaitedType(checker.getReturnTypeOfSignature(call))
  const row = result && checker.getIndexTypeOfType(result, ts.IndexKind.Number)
  if (unsafe(result) || unsafe(row) || !row.getProperty("id") || !row.getProperty("title")) throw new Error("Native Cloud announcement result must retain its typed DTO array")
}
console.log(JSON.stringify({ native_cloud_binding: checker.typeToString(serviceType), native_cloud_instance: checker.typeToString(instance), concrete_announcement_dto: true }))
