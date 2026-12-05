import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function render(payment: any) {
  const exports: any = {};
  const jsx = (type: any, props: any) => ({ type, props });
  const context = vm.createContext({ exports, require(name: string) {
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
    if (name === "@medusajs/ui") return { Badge: "Badge" };
    throw new Error(`Unexpected dependency ${name}`);
  }});
  vm.runInContext(ts.transpileModule(readFileSync(new URL("../src/admin/shared/components/payment-status.tsx", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, context);
  return exports.PaymentStatus({ payment });
}
const text = (node: any): string => typeof node === "string" ? node : Array.isArray(node) ? node.map(text).join("") : node?.props ? text(node.props.children) : "";

test("a payment badge distinguishes captured funds from authorization and acceptance", () => {
  assert.equal(render(null), null);
  for (const [status, label] of [["captured", "Paid"], ["authorized", "Authorized"], ["partially_captured", "Partially paid"], ["refunded", "Refunded"], ["not_paid", "Not paid"], [null, "Unavailable"]]) {
    assert.equal(text(render({ order_id: "order_1", status })), `Payment: ${label}`);
  }
  assert.equal(text(render({ order_id: "order_1", status: "confirmed" })), "Payment: Unavailable");
});
