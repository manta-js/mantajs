import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";
import { validateAndTransformQuery } from "@medusajs/framework/http";
import { AdminGetPromotionsRuleValueParams } from "@medusajs/medusa/api/admin/promotions/validators";
import { listRuleValueTransformQueryConfig } from "@medusajs/medusa/api/admin/promotions/query-config";
import { GET as nativeValues } from "@medusajs/medusa/api/admin/promotions/rule-value-options/[rule_type]/[rule_attribute_id]/route";

// Run the actual UI queryFn against the unchanged native validator + handler.
// This verifies the wire contract without rendering or mocking a business API.
const dashboard = path.resolve(__dirname, "../../dashboard/src");
const fieldPath = path.join(dashboard, "routes/promotions/common/edit-rules/components/rule-value-form-field/rule-value-form-field.tsx");
const source = ts.createSourceFile(fieldPath, readFileSync(fieldPath, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const callbacks: ts.Expression[] = [];
let filters: ts.Expression | undefined;
function visit(node: ts.Node) {
  if (ts.isPropertyAssignment(node) && node.name.getText(source) === "queryFn") callbacks.push(node.initializer);
  if (ts.isVariableDeclaration(node) && node.name.getText(source) === "buildFilters") filters = node.initializer;
  ts.forEachChild(node, visit);
}
visit(source);
assert.equal(callbacks.length, 1);
function expression(node: ts.Expression | undefined) {
  if (!node) return undefined;
  return ts.transpileModule(`const value = ${node.getText(source)};`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText + "\nreturn value;";
}
const compiled = expression(callbacks[0])!;
const oldFilters = filters ? new Function(expression(filters)!)() : undefined;
async function callback(sdk: any, ruleType: string, attribute: string, currencies?: string[]) {
  const helperPath = path.join(dashboard, "lib/commerce-space/rule-value-query.ts");
  const helperModule: any = existsSync(helperPath) ? await import(pathToFileURL(helperPath).href) : {};
  const helper = helperModule.ruleValueQuery ?? helperModule.default?.ruleValueQuery;
  return new Function("sdk", "ruleType", "attribute", "store", "applicationMethodTargetType", "buildFilters", "ruleValueQuery", compiled)(
    sdk, ruleType, { id: attribute }, { supported_currencies: currencies?.map((currency_code) => ({ currency_code })) }, "items", oldFilters, helper,
  );
}
const validate = validateAndTransformQuery(AdminGetPromotionsRuleValueParams, listRuleValueTransformQueryConfig);
for (const item of [
  { type: "target-rules", attribute: "product", entity: "product", key: "id", label: "title", params: { id: "prod_selected", limit: 1 }, expected: "prod_selected" },
  { type: "buy-rules", attribute: "product", entity: "product", key: "id", label: "title", params: { id: "prod_selected", limit: 1 }, expected: "prod_selected" },
  { type: "rules", attribute: "currency_code", entity: "currency", key: "code", label: "name", params: { id: "eur", limit: 1 }, expected: "eur", currencies: ["eur", "usd"] },
  { type: "rules", attribute: "country", entity: "country", key: "iso_2", label: "display_name", params: { id: "fr", limit: 1 }, expected: "fr" },
  { type: "rules", attribute: "currency_code", entity: "currency", key: "code", label: "name", params: { id: "gbp", limit: 1 }, expected: [], currencies: ["eur", "usd"] },
  { type: "rules", attribute: "currency_code", entity: "currency", key: "code", label: "name", params: { q: "e", limit: 10, offset: 0 }, expected: ["eur", "usd"], currencies: ["eur", "usd"] },
]) {
  test(`Rule value UI hydration honors native value filter ${item.type}/${item.attribute}/${JSON.stringify(item.params)}`, async () => {
    let body: any, called = 0;
    const sdk = { admin: { promotion: { listRuleValues: async (type: string, attribute: string, query: any) => {
      const req: any = { query, allowed: [], params: { rule_type: type, rule_attribute_id: attribute }, scope: { resolve: () => ({ graph: async (input: any) => {
        called++;
        assert.equal(input.entity, item.entity);
        assert.deepEqual(input.filters, { ...(item.params.q ? { q: item.params.q } : {}), [item.key]: item.expected });
        const selected = Array.isArray(item.expected) ? item.expected : [item.expected];
        return { data: selected.map((value) => ({ [item.key]: value, [item.label]: `Label ${value}` })), metadata: { count: selected.length, skip: 0, take: query.limit } };
      } }) } };
      let error: any;
      await validate(req, {} as any, (value: any) => { error = value; });
      assert.ifError(error);
      assert.equal("id" in query, false, "Native rule options accept value, not an id alias");
      await nativeValues(req, { json: (value: any) => { body = value; } } as any);
      return body;
    } } } };
    const queryFn = await callback(sdk, item.type, item.attribute, item.currencies);
    const result = await queryFn(item.params);
    assert.equal(called, 1);
    const selected = Array.isArray(item.expected) ? item.expected : [item.expected];
    assert.deepEqual(result.values, selected.map((value) => ({ value, label: `Label ${value}` })));
  });
}
