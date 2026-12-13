export type AdminRule = {
  rule_key: string;
  name: string;
  kind: "quantity" | "amount";
  product_id: string | null;
  variant_id: string | null;
  currency_code: string | null;
  audience: "default" | "all_b2b" | "groups" | "companies";
  audience_ids: string[];
  value: string | null;
  version: number;
};
export function lotExamples(value: string | null): string[] {
  if (!value || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) return [];
  const lot = BigInt(value);
  return [lot, lot * 2n, lot * 3n].map(String);
}
export function canSaveRule(rule: AdminRule, reason: string): boolean {
  if (!rule.name.trim() || !reason.trim()) return false;
  if ((rule.audience === "groups" || rule.audience === "companies") && !rule.audience_ids.length) return false;
  if (rule.kind === "quantity") {
    if (!rule.product_id || (!rule.version && !rule.variant_id)) return false;
    return rule.value === null || lotExamples(rule.value).length > 0;
  }
  return /^[a-z]{3}$/.test(rule.currency_code ?? "") && (rule.value === null || /^(0|[1-9]\d*)(\.\d+)?$/.test(rule.value));
}
export function ruleWriteBody(rule: AdminRule, reason: string, requestKey: string) {
  const {version, ...fields} = rule;
  return {...fields, product_id:rule.kind === "quantity" ? rule.product_id : null,
    variant_id:rule.kind === "quantity" ? rule.variant_id ?? null : null,
    currency_code:rule.kind === "amount" ? rule.currency_code : null,
    expected_version:version,reason,request_key:requestKey};
}
