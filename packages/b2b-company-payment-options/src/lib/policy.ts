import { createHash } from "node:crypto";
import { getBankSettings, isBankProvider } from "./bank-transfer";
import { resolveEffectivePaymentOptions } from "./effective-policy";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  MedusaError,
  Modules,
  ContainerRegistrationKeys,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { paymentTermsSchema } from "./schedule";
import type CompanyPaymentOptionsService from "../modules/b2b-company-payment-options/service";

const providerDataSchema = z
  .object({
    payment_method_types: z
      .array(z.enum(["card", "sepa_debit"]))
      .min(1)
      .max(2)
      .optional(),
    capture_method: z.enum(["automatic", "manual"]).optional(),
    automatic_payment_methods: z
      .object({ enabled: z.boolean() })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.payment_method_types?.includes("sepa_debit") &&
      data.capture_method !== "automatic"
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "SEPA debit requires automatic capture",
      });
    if (
      data.payment_method_types?.length &&
      data.automatic_payment_methods?.enabled
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Choose explicit instrument types or automatic payment methods",
      });
  });
export const paymentMethodSchema = z
  .object({
    code: z.string().regex(/^[a-z][a-z0-9_]{0,49}$/),
    label: z.string().trim().min(1).max(100),
    provider_id: z.string().min(1).max(200),
    kind: z.enum(["immediate", "deferred"]),
    instructions: z.string().trim().max(2000).optional(),
    terms: paymentTermsSchema.optional(),
    provider_data: providerDataSchema.optional(),
  })
  .strict();
export const paymentMethodsSchema = z
  .array(paymentMethodSchema)
  .max(20)
  .superRefine((methods, ctx) => {
    if (new Set(methods.map((method) => method.code)).size !== methods.length)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Payment method code must be unique",
      });
  });
export type PaymentOption = z.infer<typeof paymentMethodSchema>;
export const paymentService = (scope: MedusaContainer) =>
  scope.resolve<CompanyPaymentOptionsService>("b2b_company_payment_options");
export const paymentPolicyLock = (companyId: string) =>
  `company-payment-policy:${companyId}`;
export const catalogMethodsSchema = z
  .array(paymentMethodSchema.extend({ default_enabled: z.boolean() }))
  .max(20)
  .superRefine((methods, ctx) => {
    if (new Set(methods.map((m) => m.code)).size !== methods.length)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Payment method code must be unique",
      });
  });
export const paymentOverridesSchema = z
  .array(
    z
      .object({ code: paymentMethodSchema.shape.code, enabled: z.boolean() })
      .strict(),
  )
  .max(20)
  .superRefine((rules, ctx) => {
    if (new Set(rules.map((r) => r.code)).size !== rules.length)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Payment override code must be unique",
      });
  });
export const companyOverrideScope = (companyId: string) =>
  `company:${companyId}`;
export const resourceOverrideScope = (resourceId: string) =>
  `order:${resourceId}`;
export async function paymentResource(
  scope: MedusaContainer,
  companyId: string,
  resourceId: string,
  draftOnly = false,
) {
  const { data } = await scope
    .resolve<any>(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order",
      fields: ["id", "metadata", "is_draft_order"],
      filters: { id: resourceId },
    });
  const order = data[0];
  if (!order || order.metadata?.b2b_context?.company_id !== companyId)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Payment exception is not available in this company",
    );
  if (draftOnly && !order.is_draft_order)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Payment exceptions are frozen when the draft becomes an order",
    );
  return order;
}
/** One collection request only. Mutations must use getPaymentPolicy for fresh inputs. */
export function createPaymentPolicyReader(
  scope: MedusaContainer,
  companyId: string,
) {
  let bankRead: ReturnType<typeof getBankSettings> | undefined;
  let companyRead: Promise<unknown> | undefined;
  let legacyRead:
    | ReturnType<CompanyPaymentOptionsService["listCompanyPaymentPolicies"]>
    | undefined;
  let catalogRead:
    | ReturnType<CompanyPaymentOptionsService["listPaymentShopCatalogs"]>
    | undefined;
  let companyRulesRead:
    | ReturnType<CompanyPaymentOptionsService["listPaymentPolicyOverrides"]>
    | undefined;
  let providersRead:
    | Promise<{ id: string; is_enabled?: boolean }[]>
    | undefined;
  return async (resourceId?: string) => {
    await (companyRead ??= scope
      .resolve<any>("b2b_core")
      .retrieveCompany(companyId));
    if (resourceId) await paymentResource(scope, companyId, resourceId);
    const service = paymentService(scope);
    const [[policy], [catalog], [company], resources] = await Promise.all([
      (legacyRead ??= service.listCompanyPaymentPolicies({
        company_id: companyId,
      })),
      (catalogRead ??= service.listPaymentShopCatalogs(
        { scope: "shop" },
        { order: { version: "DESC" }, take: 1 },
      )),
      (companyRulesRead ??= service.listPaymentPolicyOverrides(
        { scope: companyOverrideScope(companyId) },
        { order: { version: "DESC" }, take: 1 },
      )),
      resourceId
        ? service.listPaymentPolicyOverrides(
            { scope: resourceOverrideScope(resourceId) },
            { order: { version: "DESC" }, take: 1 },
          )
        : Promise.resolve([]),
    ]);
    const resource = resources[0];
    if (resource && resource.company_id !== companyId)
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "Payment exception is not available in this company",
      );
    const legacy = paymentMethodsSchema.parse(policy?.methods ?? []);
    const catalogMethods = catalogMethodsSchema.parse(catalog?.methods ?? []);
    const companyRules = paymentOverridesSchema.parse(company?.overrides ?? []);
    const resourceRules = paymentOverridesSchema.parse(
      resource?.overrides ?? [],
    );
    const providers = await (providersRead ??= scope
      .resolve(Modules.PAYMENT)
      .listPaymentProviders({ is_enabled: true }));
    const effective = resolveEffectivePaymentOptions(
      catalogMethods,
      legacy,
      companyRules,
      resourceRules,
      providers.filter((p) => p.is_enabled).map((p) => p.id),
    );
    const hasBank = (method: PaymentOption) =>
      isBankProvider(method.provider_id) ||
      (method.terms?.installments ?? []).some(
        (i) => !!i.provider_id && isBankProvider(i.provider_id),
      );
    const bank = effective.options.some(hasBank)
      ? await (bankRead ??= getBankSettings(scope))
      : null;
    if (bank && !bank.enabled)
      effective.options = effective.options.filter(
        (method) => !hasBank(method),
      );
    const token = createHash("sha256")
      .update(
        JSON.stringify([
          catalog ?? null,
          policy ?? null,
          company ?? null,
          resource ?? null,
          effective.options,
          ...(bank ? [bank] : []),
        ]),
      )
      .digest("hex");
    return {
      payment_options: effective.options,
      version:
        !catalog && !company && !resource
          ? (policy?.version ?? 0)
          : parseInt(token.slice(0, 7), 16),
      provenance: {
        token,
        shop_version: catalog?.version ?? 0,
        company_version: policy?.version ?? 0,
        override_version: company?.version ?? 0,
        resource_version: resource?.version ?? 0,
        resource_id: resourceId ?? null,
        options: effective.provenance,
      },
    };
  };
}
export async function getPaymentPolicy(
  scope: MedusaContainer,
  companyId: string,
  resourceId?: string,
) {
  return createPaymentPolicyReader(scope, companyId)(resourceId);
}
export async function getPaymentOptions(
  scope: MedusaContainer,
  companyId: string,
  resourceId?: string,
): Promise<PaymentOption[]> {
  return (await getPaymentPolicy(scope, companyId, resourceId)).payment_options;
}
export async function requirePaymentOption(
  scope: MedusaContainer,
  companyId: string,
  code: string,
  resourceId?: string,
): Promise<PaymentOption> {
  const method = (await getPaymentOptions(scope, companyId, resourceId)).find(
    (method) => method.code === code,
  );
  if (!method)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Payment option is not available for this company",
    );
  return method;
}
// Provider-only carts cannot persist an accepted schedule. Only the legacy full-payment
// grants are eligible; structured terms must be selected by option code in schedule checkout.
function isProviderOnlyCartOption(method: PaymentOption): boolean {
  return method.terms === undefined && method.provider_data === undefined;
}
const providerOnlyCartError =
  "Payment option is not available for provider-only cart checkout; use option-code schedule checkout for structured payment terms";

export async function requirePaymentProvider(
  scope: MedusaContainer,
  companyId: string,
  providerId: unknown,
): Promise<PaymentOption> {
  const method = (await getPaymentOptions(scope, companyId)).find(
    (method) =>
      method.provider_id === providerId && isProviderOnlyCartOption(method),
  );
  if (!method)
    throw new MedusaError(MedusaError.Types.FORBIDDEN, providerOnlyCartError);
  return method;
}
const processableStatuses = new Set([
  "pending",
  "requires_more",
  "authorized",
  "captured",
  "pending_authorization",
]);
export type PolicyCart = {
  metadata?: Record<string, any> | null;
  payment_collection?: {
    payment_sessions?: { provider_id: string; status: string }[];
  } | null;
};
export function assertCartSessionsAllowed(
  options: PaymentOption[],
  cart: PolicyCart,
) {
  if (!cart.metadata?.b2b_context?.company_id) return;
  const allowed = new Set(
    options
      .filter(isProviderOnlyCartOption)
      .map((method) => method.provider_id),
  );
  const sessions = cart.payment_collection?.payment_sessions ?? [];
  if (
    sessions.some(
      (session) =>
        processableStatuses.has(session.status) &&
        !allowed.has(session.provider_id),
    )
  )
    throw new MedusaError(MedusaError.Types.FORBIDDEN, providerOnlyCartError);
}
export async function assertCartPaymentPolicy(
  scope: MedusaContainer,
  cart: PolicyCart,
) {
  const companyId = cart.metadata?.b2b_context?.company_id;
  if (!companyId) return;
  assertCartSessionsAllowed(await getPaymentOptions(scope, companyId), cart);
}
