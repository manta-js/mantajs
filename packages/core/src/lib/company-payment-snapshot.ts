import { createHash } from "node:crypto";
import { BigNumber, MedusaError } from "@medusajs/framework/utils";
export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
const rows = (value: unknown) => Array.isArray(value) ? value as unknown[] : [];
const pick = (value: unknown, fields: readonly string[]) => Object.fromEntries(fields.map(key=>[key,record(value)[key]??null]));
function sortedLines(value: unknown, fields: readonly string[]) {
  return rows(value).map(row=>pick(row,fields)).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
}
function canonical(input:unknown):unknown {
  // Native BigNumber.toJSON rounds below epsilon; snapshot before JSON encoding.
  if(input instanceof BigNumber)return String(input.raw?.value??input.numeric);
  if(input instanceof Date)return input.toISOString();
  if(Array.isArray(input))return input.map(canonical);
  if(input && typeof input==="object")return Object.fromEntries(Object.entries(input).sort(([a],[b])=>a.localeCompare(b)).map(([key,value])=>[key,canonical(value)]));
  return input;
}
export function paymentCandidate(cart: Record<string, unknown>):Record<string,unknown> {
  const addressFields=["first_name","last_name","company","address_1","address_2","city","postal_code","country_code","province","phone"];
  return canonical({
    schema_version:1,
    ...pick(cart,["id","customer_id","currency_code","region_id","sales_channel_id","email","total","raw_total","subtotal","raw_subtotal","tax_total","raw_tax_total","discount_total","raw_discount_total","shipping_total","raw_shipping_total","credit_line_total","raw_credit_line_total"]),
    payment_collection:pick(cart.payment_collection,["id","amount","raw_amount","currency_code"]),
    shipping_address:pick(cart.shipping_address,addressFields),billing_address:pick(cart.billing_address,addressFields),
    items:sortedLines(cart.items,["id","variant_id","quantity","unit_price","raw_unit_price","total","raw_total","tax_total","raw_tax_total","discount_total","raw_discount_total","is_tax_inclusive"]),
    shipping_methods:sortedLines(cart.shipping_methods,["id","shipping_option_id","amount","raw_amount","total","raw_total","tax_total","raw_tax_total","discount_total","raw_discount_total","is_tax_inclusive"]),
    credit_lines:sortedLines(cart.credit_lines,["id","reference","reference_id","amount","raw_amount","metadata"]),
  }) as Record<string,unknown>;
}
export function paymentFingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}
export function paymentConflict(message: string): never {
  throw new MedusaError(MedusaError.Types.CONFLICT,message,"payment_reconciliation_required");
}

/** Optional optimistic check can only refuse; it never grants placement rights. */
export function capturePaymentReview(cart:Record<string,unknown>,expectedUpdatedAt?:string):string|undefined {
  if(expectedUpdatedAt===undefined)return undefined;
  const actual=cart.updated_at instanceof Date?cart.updated_at.getTime():typeof cart.updated_at==="string"?Date.parse(cart.updated_at):NaN;
  if(!Number.isFinite(actual) || actual!==Date.parse(expectedUpdatedAt))
    throw new MedusaError(MedusaError.Types.CONFLICT,"Cart changed after review; review it again before payment","checkout_review_changed");
  return paymentFingerprint(paymentCandidate(cart));
}
export function assertPaymentReview(cart:Record<string,unknown>,expectedFingerprint?:string):void {
  if(expectedFingerprint!==undefined && paymentFingerprint(paymentCandidate(cart))!==expectedFingerprint)
    throw new MedusaError(MedusaError.Types.CONFLICT,"Cart pricing, taxes or delivery changed during refresh; review it again before payment","checkout_review_changed");
}
