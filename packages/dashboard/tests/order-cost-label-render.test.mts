import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import ts from "typescript"
import { record, callable } from "./helpers.mts"

// Extract the production leaf to avoid mocking the entire Order detail page.
// Its native Text component and rendered label/value markup remain real.
const source = readFileSync(new URL("../src/routes/orders/order-detail/components/order-summary-section/order-summary-section.tsx", import.meta.url), "utf8")
const parsed = ts.createSourceFile("order-summary-section.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
const statement = parsed.statements.find(node => ts.isVariableStatement(node) && node.declarationList.declarations.some(declaration => ts.isIdentifier(declaration.name) && declaration.name.text === "Cost"))
assert.ok(statement)
const require = createRequire(import.meta.url)
const result = await build({ stdin: { contents: `import { Text } from '@medusajs/ui'; ${ts.createPrinter().printNode(ts.EmitHint.Unspecified, statement, parsed)}; export {Cost};`, loader: "tsx" }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", plugins: [{name:"native-cost",setup(builder){builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|@medusajs\/ui)$/}, args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}))}}] })
stop()
const loaded = record(await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`))
callable(loaded.Cost)
const Cost = loaded.Cost as React.ComponentType<{label: React.ReactNode;value:string;secondaryValue?:string}>
test("Order cost labels permit the native shipping disclosure without an invalid paragraph",()=>{
  const html = renderToStaticMarkup(React.createElement(Cost,{label:React.createElement("div",{"data-cost-toggle":"true",onClick(){}},"Shipping"),value:"€10.00",secondaryValue:"€12.00"}))
  assert.ok(html.includes('data-cost-toggle="true"'))
  assert.doesNotMatch(html,/<p\b[^>]*>\s*<div\b/)
  assert.match(html,/<div[^>]*class="[^\"]*\btxt-compact-small\b[^\"]*"[^>]*><div data-cost-toggle="true">Shipping<\/div>/)
  assert.ok(html.includes("€10.00"));assert.ok(html.includes("€12.00"))
})
