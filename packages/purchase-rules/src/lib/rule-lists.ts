import { MedusaError } from "@medusajs/framework/utils";
import { decimal } from "./policy";
export type RuleVersion = {
  rule_key: string;
  name: string;
  kind: "quantity" | "amount";
  product_id: string | null;
  variant_id?: string | null;
  currency_code: string | null;
  audience: "default" | "all_b2b" | "groups" | "companies";
  audience_ids: string[];
  value: string | null;
  version: number;
};
export type RuleContext = {
  company_id: string;
  group_ids: readonly string[];
  kind: "quantity" | "amount";
  product_id?: string | null;
  variant_id?: string | null;
  currency_code?: string | null;
};
/** Latest audited version of every list, including tombstones (null). */
export function latestRules(rows: readonly RuleVersion[]): RuleVersion[] {
  const latest = new Map<string, RuleVersion>();
  for (const row of rows)
    if (
      !latest.has(row.rule_key) ||
      latest.get(row.rule_key)!.version < row.version
    )
      latest.set(row.rule_key, row);
  return [...latest.values()];
}
export function resolveRule(
  context: RuleContext,
  rows: readonly RuleVersion[],
) {
  const applicable = latestRules(rows).filter(
    (r) =>
      r.kind === context.kind &&
      r.product_id === (context.product_id ?? null) &&
      ((r.variant_id ?? null) === null || r.variant_id === context.variant_id) &&
      r.currency_code === (context.currency_code ?? null) &&
      r.value !== null,
  );
  const targeted = applicable.filter(
    (r) =>
      r.audience === "all_b2b" ||
      (r.audience === "companies" &&
        r.audience_ids.includes(context.company_id)) ||
      (r.audience === "groups" &&
        r.audience_ids.some((id) => context.group_ids.includes(id))),
  );
  const defaults = applicable.filter((r) => r.audience === "default");
  // A variant-specific shop default replaces inheritance from the product's
  // shop default. Targeted audiences still compete together by lowest value.
  const variantDefaults = context.variant_id
    ? defaults.filter((r) => r.variant_id === context.variant_id)
    : [];
  const candidates = targeted.length ? targeted : variantDefaults.length ? variantDefaults : defaults;
  let selected: RuleVersion | undefined;
  for (const r of candidates.sort((a, b) =>
    a.rule_key.localeCompare(b.rule_key),
  )) {
    const value = decimal(r.value, "rule value");
    if (
      context.kind === "quantity" &&
      (!value.isInteger() || value.lt(1) || value.gt(Number.MAX_SAFE_INTEGER))
    )
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Quantity multiple must be a positive safe integer",
      );
    if (!selected || value.lt(decimal(selected.value))) selected = r;
  }
  return {
    value: selected
      ? decimal(selected.value).toFixed()
      : context.kind === "quantity"
        ? "1"
        : "0",
    source: selected ? (targeted.length ? "list" : "default") : "none",
    rule_key: selected?.rule_key ?? null,
    policy_version: selected?.version ?? null,
  };
}
