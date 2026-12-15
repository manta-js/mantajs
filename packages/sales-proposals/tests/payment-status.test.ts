import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const translations = JSON.parse(readFileSync(new URL("../src/admin/i18n/index.ts",import.meta.url),"utf8").replace(/^export default /,"").trim().replace(/;$/, ""));
function render(payment: any, language = "en") {
  const exports: any = {};
  const jsx = (type: any, props: any) => ({ type, props });
  const context = vm.createContext({ exports, require(name: string) {
    if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
    if (name === "react-i18next") return {useTranslation:()=>({t:(key:string,fallback:string)=>key.split(".").reduce((row:any,part:string)=>row?.[part],translations[language].translation)??fallback})};
    if (name === "@medusajs/ui") return { StatusBadge: "StatusBadge" };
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

test("payment status uses the active French locale",()=>{
 assert.equal(text(render({order_id:"order",status:"captured"},"fr")),"Paiement: Payé")
 assert.equal(text(render({order_id:"order",status:null},"fr")),"Paiement: Indisponible")
})

test("native status color distinguishes captured funds from authorization", () => {
  assert.equal(render({ order_id: "order", status: "captured" }).props.color, "green");
  assert.equal(render({ order_id: "order", status: "authorized" }).props.color, "blue");
  assert.equal(render({ order_id: "order", status: "not_paid" }).props.color, "grey");
});
