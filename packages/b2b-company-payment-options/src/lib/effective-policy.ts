import type { PaymentOption } from "./policy";
export type CatalogMethod = PaymentOption & { default_enabled: boolean };
export type PaymentOverride = { code: string; enabled: boolean };
export function resolveEffectivePaymentOptions(
  catalog: CatalogMethod[],
  legacy: PaymentOption[],
  company: PaymentOverride[],
  resource: PaymentOverride[],
  enabledProviders: string[],
) {
  const definitions = new Map<string, PaymentOption>();
  const selected = new Set<string>();
  const provenance: Record<
    string,
    "shop" | "legacy_company" | "company" | "resource"
  > = {};
  for (const { default_enabled, ...method } of catalog) {
    definitions.set(method.code, method);
    if (default_enabled) {
      selected.add(method.code);
      provenance[method.code] = "shop";
    }
  }
  for (const method of legacy) {
    definitions.set(method.code, method);
    selected.add(method.code);
    provenance[method.code] = "legacy_company";
  }
  for (const [overrides, source] of [
    [company, "company"],
    [resource, "resource"],
  ] as const) {
    for (const rule of overrides) {
      if (!definitions.has(rule.code)) continue;
      if (rule.enabled) selected.add(rule.code);
      else selected.delete(rule.code);
      provenance[rule.code] = source;
    }
  }
  const enabled = new Set(enabledProviders);
  return {
    options: [...definitions.values()].filter(
      (method) =>
        selected.has(method.code) &&
        enabled.has(method.provider_id) &&
        (method.terms?.installments ?? []).every(
          (i) => !i.provider_id || enabled.has(i.provider_id),
        ),
    ),
    provenance,
  };
}
const providerReserved = new Set([
  "payment_method_types",
  "capture_method",
  "automatic_payment_methods",
  "payment_method_options",
  "payment_method_configuration",
  "off_session",
  "confirm",
  "setup_future_usage",
  "shared_payment_token",
  "id",
  "status",
  "amount",
  "currency",
  "currency_code",
  "customer",
  "customer_id",
  "client_secret",
  "reference",
  "instructions",
  "awaiting_receipt",
  "canceled",
  "captured_at",
  "authorized_at",
]);
/** The browser supplies instrument tokens and interaction results, never the commercial provider policy. */
export function paymentProviderData(
  method: PaymentOption,
  provider: string,
  buyer: Record<string, unknown> = {},
) {
  const data = Object.fromEntries(
    Object.entries(buyer).filter(([key]) => !providerReserved.has(key)),
  );
  return {
    ...data,
    ...(provider === method.provider_id ? (method.provider_data ?? {}) : {}),
  };
}
export function installmentStatus(
  i: { amount: number; paid: number; due_at?: string | Date | null },
  canceled: boolean,
  now = Date.now(),
) {
  if (canceled) return "canceled" as const;
  if (i.paid >= i.amount) return "paid" as const;
  const at = i.due_at ? new Date(i.due_at).getTime() : null;
  if (at !== null && at < now) return "overdue" as const;
  if (i.paid > 0) return "partially_paid" as const;
  if (at === null || at > now) return "planned" as const;
  return "due" as const;
}
