import { createHash } from "node:crypto";
import { MedusaError } from "@medusajs/framework/utils";
export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
const rows = (value: unknown) => Array.isArray(value) ? value as unknown[] : [];
const pick = (value: unknown, fields: readonly string[]) => Object.fromEntries(fields.map(key=>[key,record(value)[key]??null]));
function sortedLines(value: unknown, fields: readonly string[]) {
  return rows(value).map(row=>pick(row,fields)).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
}
export function paymentCandidate(cart: Record<string, unknown>) {
  const addressFields=["first_name","last_name","company","address_1","address_2","city","postal_code","country_code","province","phone"];
  return {
    schema_version:1,
    ...pick(cart,["id","customer_id","currency_code","region_id","sales_channel_id","email","total","raw_total","subtotal","raw_subtotal","tax_total","raw_tax_total","discount_total","raw_discount_total","shipping_total","raw_shipping_total"]),
    shipping_address:pick(cart.shipping_address,addressFields),billing_address:pick(cart.billing_address,addressFields),
    items:sortedLines(cart.items,["id","variant_id","quantity","unit_price","raw_unit_price","total","raw_total","tax_total","raw_tax_total","discount_total","raw_discount_total","is_tax_inclusive"]),
    shipping_methods:sortedLines(cart.shipping_methods,["id","shipping_option_id","amount","raw_amount","total","raw_total","tax_total","raw_tax_total","discount_total","raw_discount_total","is_tax_inclusive"]),
    credit_lines:sortedLines(cart.credit_lines,["id","reference","reference_id","amount","raw_amount","metadata"]),
  };
}
export function paymentFingerprint(value: unknown): string {
  const sort=(input:unknown):unknown=>Array.isArray(input)?input.map(sort):input&&typeof input==="object"?Object.fromEntries(Object.entries(input).sort(([a],[b])=>a.localeCompare(b)).map(([key,v])=>[key,sort(v)])):input;
  return createHash("sha256").update(JSON.stringify(sort(JSON.parse(JSON.stringify(value))))).digest("hex");
}
export function paymentConflict(message: string): never {
  throw new MedusaError(MedusaError.Types.CONFLICT,message,"payment_reconciliation_required");
}
