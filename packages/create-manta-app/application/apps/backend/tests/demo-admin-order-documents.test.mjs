import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import ts from "typescript"

const source = fs.readFileSync(new URL("../src/lib/admin-order-documents.ts", import.meta.url), "utf8")
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const module = { exports: {} }
new Function("exports", "module", compiled)(module.exports, module)
const { adminOrderDocumentsBase } = module.exports

test("packing slip widget uses the Company Admin boundary for an attributed Order", () => {
  assert.equal(adminOrderDocumentsBase({ id: "order_a", b2b_context: { company_id: "company_a" } }), "/admin/b2b/orders/order_a")
})
test("personal Orders keep their native Admin boundary; metadata is not Company attribution", () => {
  for (const order of [{ id: "order_a" }, { id: "order_a", metadata: { b2b_company_id: "company_a" } }, { id: "order_a", b2b_context: null }])
    assert.equal(adminOrderDocumentsBase(order), "/admin/orders/order_a")
})
test("the widget never turns malformed attribution into an alternate API route", () => {
  for (const context of [{}, { company_id: "" }, { company_id: 1 }, "company_a"])
    assert.equal(adminOrderDocumentsBase({ id: "order_a", b2b_context: context }), "/admin/orders/order_a")
  assert.equal(adminOrderDocumentsBase({ id: "order/a" }), "/admin/orders/order%2Fa")
})
