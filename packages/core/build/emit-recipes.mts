// Emit runnable npm documentation recipes; TypeScript sources remain canonical.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const root = fileURLToPath(new URL('../../..', import.meta.url));
const selected = process.argv.indexOf('--package');
const packages = selected === -1 ? ['core', 'quotation', 'sales-proposals'] : [process.argv[selected + 1]];
for (const name of packages) {
 if (!name || !['core', 'quotation', 'sales-proposals'].includes(name)) throw Error('--package must name core, quotation or sales-proposals');
 const directory = path.join(root, 'packages', name, 'docs/recipes');
 const input = path.join(directory, 'negotiation.mts');
 const result = ts.transpileModule(await readFile(input, 'utf8'), {
  fileName: input,
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext, strict: true },
  reportDiagnostics: true,
 });
 const diagnostics = result.diagnostics?.filter(item => item.category === ts.DiagnosticCategory.Error) ?? [];
 if (diagnostics.length) throw Error(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
  getCanonicalFileName: value => value, getCurrentDirectory: () => root, getNewLine: () => '\n',
 }));
 await writeFile(path.join(directory, 'negotiation.mjs'), '// Generated from negotiation.mts during package build.\n' + result.outputText);
}
