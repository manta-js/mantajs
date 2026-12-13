import { createHash } from "node:crypto";
import { BigNumber, MathBN, MedusaError } from "@medusajs/framework/utils";
export const canonicalDraftValue = (value: any): any => Array.isArray(value) ? value.map(canonicalDraftValue) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalDraftValue(value[key])])) : value;
export const draftSnapshotHash = (value: unknown) => createHash("sha256").update(JSON.stringify(canonicalDraftValue(value))).digest("hex");
function decimal(raw: any, fallback: any = 0): string {
 try { const result = new BigNumber(raw ?? fallback).bigNumber.toFixed(); if (!/^-?\d+(?:\.\d+)?$/.test(result)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid decimal"); return result; } catch { throw new MedusaError(MedusaError.Types.INVALID_DATA, "Native Draft monetary data is unreadable"); }
}
const select = (value: any, keys: string[]) => Object.fromEntries(keys.filter(key => value?.[key] !== undefined).map(key => [key, value[key]]));
const address = (value: any) => value ? select(value, ["first_name", "last_name", "company", "address_1", "address_2", "city", "province", "postal_code", "country_code", "phone"]) : null;
const tax = (value: any) => select(value, ["code", "name", "rate", "provider_id"]);
const adjustment = (value: any) => ({ ...select(value, ["code", "promotion_id", "description", "is_tax_inclusive"]), amount: decimal(value.raw_amount, value.amount) });
/** Semantic authority excludes PSP state and financing movements. Monetary values
 * are taken from native raw BigNumbers, never converted through Number. */
export function negotiatedDraftSnapshot(native: any, companyId: string, propositionId: string, revision: number) {
 return canonicalDraftValue({ schema_version: 1, resource_reference: { type: "draft_order", id: native.id }, company_id: companyId, proposition_id: propositionId, revision,
  currency_code: native.currency_code, region_id: native.region_id ?? null, sales_channel_id: native.sales_channel_id ?? null, email: native.email ?? null,
  amount: decimal(MathBN.add(native.raw_total ?? native.total ?? 0, native.raw_credit_line_total ?? native.credit_line_total ?? 0)),
  items: (native.items ?? []).map((item: any) => ({ ...select(item, ["id", "variant_id", "title", "variant_title", "variant_sku", "is_tax_inclusive"]), quantity: decimal(item.raw_quantity, item.quantity), unit_price: decimal(item.raw_unit_price, item.unit_price), total: decimal(item.raw_total, item.total), tax_lines: (item.tax_lines ?? []).map(tax), adjustments: (item.adjustments ?? []).map(adjustment) })),
  shipping_methods: (native.shipping_methods ?? []).map((method: any) => ({ ...select(method, ["id", "name", "shipping_option_id", "data", "is_tax_inclusive"]), amount: decimal(method.raw_amount, method.amount), tax_lines: (method.tax_lines ?? []).map(tax), adjustments: (method.adjustments ?? []).map(adjustment) })),
  shipping_address: address(native.shipping_address), billing_address: address(native.billing_address), promotions: (native.promotions ?? []).map((promotion: any) => select(promotion, ["id", "code", "type", "is_automatic"])),
 });
}
