import assert from "node:assert/strict"
import { createRequire } from "node:module"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
const require = createRequire(import.meta.url)
const { normalizeQueryDeclarations } = require("../scripts/normalize-query-declarations.cjs")
const normalize = text => normalizeQueryDeclarations(text, "2.25.1")
const translation = "    translation_settings: TranslationSettings\n"
const quotes = "    b2b_quote_settings: B2bQuoteSettings\n"
// Exact adjacent pair reproduced by native all-extension build, query lines 3252/3253.
const purchase = "    purchase_rules_settings: PurchaseRulesSettings\n"
// Native all-extension build TYPECHECK.log, lines 3617/3618 and 3623/3624.
const lists = "    lists_settings: ListsSettings\n"
const approvals = "    approval_settings: ApprovalSettings\n"

test("only the five reproduced adjacent pairs are removed and the second pass is unchanged", () => {
  const before = "type Query = {\n" + translation.repeat(2) + quotes.repeat(2) + purchase.repeat(2) + lists.repeat(2) + approvals.repeat(2) + "}\n"
  const result = normalize(before)
  assert.equal(result.text, "type Query = {\n" + translation + quotes + purchase + lists + approvals + "}\n")
  assert.deepEqual(result.properties, ["translation_settings", "b2b_quote_settings", "purchase_rules_settings", "lists_settings", "approval_settings"])
  assert.deepEqual(normalize(result.text), { text: result.text, properties: [] })
})

test("different types, nonadjacent duplicates and unknown properties remain untouched", () => {
  for (const text of [
    ...[lists, approvals].flatMap(line => [
      line + line.replace(/: .*/, ": DifferentType"),
      line + "    keep: string\n" + line,
      ("    " + line).repeat(2),
      line.replaceAll("\n", "\r\n").repeat(2),
    ]),
    quotes + "    b2b_quote_settings: DifferentType\n",
    purchase + "    purchase_rules_settings: DifferentType\n",
    purchase + "    keep: string\n" + purchase,
    ("    " + purchase).repeat(2),
    purchase.replaceAll("\n", "\r\n").repeat(2),
    translation + "    keep: string\n" + translation,
    quotes + "    keep: string\n" + quotes,
    "    other: string\n".repeat(2),
    ("    " + quotes).repeat(2),
    quotes.replaceAll("\n", "\r\n").repeat(2),
  ]) assert.deepEqual(normalize(text), { text, properties: [] })
})

test("triplicates and multiple pairs refuse instead of normalizing a changed generator shape", () => {
  for (const text of [translation.repeat(3), quotes.repeat(3), purchase.repeat(3), ...[lists, approvals].flatMap(line => [line.repeat(3), line.repeat(2) + "    keep: string\n" + line.repeat(2)]), quotes.repeat(2) + "    keep: string\n" + quotes.repeat(2), purchase.repeat(2) + "    keep: string\n" + purchase.repeat(2)])
    assert.throws(() => normalize(text), /Unexpected multiple/)
  for (const line of [translation, quotes, purchase, lists, approvals])
    assert.throws(() => normalizeQueryDeclarations(line.repeat(2), "2.23.2"), /compatibility/)
})

test("an injected missing declaration type survives normalization and strict TypeScript still rejects it", t => {
  const ts = require("typescript")
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "manta-declarations-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const before = "type B2bQuoteSettings = string\ntype PurchaseRulesSettings = string\ntype ListsSettings = string\ntype ApprovalSettings = string\ntype Query = {\n" + quotes.repeat(2) + purchase.repeat(2) + lists.repeat(2) + approvals.repeat(2) + "    injected: MissingDeclarationType\n}\n"
  const result = normalize(before)
  assert(result.text.includes("injected: MissingDeclarationType"))
  const file = path.join(dir, "query-entry-points.d.ts")
  fs.writeFileSync(file, result.text)
  const program = ts.createProgram([file], { noEmit: true, skipLibCheck: false, target: ts.ScriptTarget.ES2021, types: [] })
  const diagnostics = ts.getPreEmitDiagnostics(program)
  assert(diagnostics.some(item => item.code === 2304 && ts.flattenDiagnosticMessageText(item.messageText, "\n").includes("MissingDeclarationType")))
  assert(!diagnostics.some(item => item.code === 2300))
})

test("the five reproduced pairs fail strict declarations before normalization and pass after it", t => {
  const ts = require("typescript")
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "manta-known-declarations-"))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = path.join(dir, "query-entry-points.d.ts")
  const before = "type TranslationSettings = string\ntype B2bQuoteSettings = string\ntype PurchaseRulesSettings = string\ntype ListsSettings = string\ntype ApprovalSettings = string\ntype Query = {\n" + [translation, quotes, purchase, lists, approvals].map(line => line.repeat(2)).join("") + "}\n"
  const diagnostics = text => {
    fs.writeFileSync(file, text)
    return ts.getPreEmitDiagnostics(ts.createProgram([file], { noEmit: true, skipLibCheck: false, strict: true, target: ts.ScriptTarget.ES2021, types: [] }))
  }
  assert.equal(diagnostics(before).filter(item => item.code === 2300).length, 10)
  assert.deepEqual(diagnostics(normalize(before).text), [])
})
