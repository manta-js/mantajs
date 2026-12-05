import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules, MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import {
  paymentService,
  catalogMethodsSchema,
  paymentMethodsSchema,
  paymentOverridesSchema,
  getPaymentPolicy,
  companyOverrideScope,
  resourceOverrideScope,
  paymentResource,
  paymentPolicyLock,
  type PaymentOption,
} from "./policy";
import { parseInput } from "./schedule";
import { resolveTemplateMethods } from "./term-templates";
const actor = (req: MedusaRequest) =>
  (req as any).auth_context?.actor_id ?? null;
function hasUnavailableProvider(method: PaymentOption, enabled: Set<string>) {
  return (
    !enabled.has(method.provider_id) ||
    method.terms?.installments.some(
      (i) => i.provider_id && !enabled.has(i.provider_id),
    )
  );
}
async function enabledProviders(req: MedusaRequest) {
  return (
    await req.scope
      .resolve(Modules.PAYMENT)
      .listPaymentProviders({ is_enabled: true })
  ).filter((p) => p.is_enabled);
}
export async function adminPaymentCatalog(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const service = paymentService(req.scope);
  if (req.method === "POST") {
    const input = parseInput(
      z
        .object({ methods: z.array(z.record(z.string(), z.unknown())).max(20) })
        .strict(),
      req.body,
    );
    const methods = parseInput(
      catalogMethodsSchema,
      await resolveTemplateMethods(req.scope, input.methods),
    );
    const enabled = new Set((await enabledProviders(req)).map((p) => p.id));
    if (methods.some((method) => hasUnavailableProvider(method, enabled)))
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Catalog methods must use registered enabled payment providers",
      );
    await req.scope
      .resolve(Modules.LOCKING)
      .execute("b2b-payment-shop-catalog", async () => {
        const [previous] = await service.listPaymentShopCatalogs(
          { scope: "shop" },
          { order: { version: "DESC" }, take: 1 },
        );
        const values = {
          scope: "shop",
          methods,
          version: (previous?.version ?? 0) + 1,
          changed_by: actor(req),
        };
        await service.createPaymentShopCatalogs(values);
      });
  }
  const [catalog] = await service.listPaymentShopCatalogs(
    { scope: "shop" },
    { order: { version: "DESC" }, take: 1 },
  );
  return res.json({
    catalog: catalog ?? { scope: "shop", methods: [], version: 0 },
    providers: await enabledProviders(req),
  });
}
export async function adminPaymentOverrides(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const companyId = req.params.company_id,
    resourceId = req.params.order_id;
  await req.scope.resolve<any>("b2b_core").retrieveCompany(companyId);
  if (resourceId)
    await paymentResource(
      req.scope,
      companyId,
      resourceId,
      req.method === "POST",
    );
  const scope = resourceId
    ? resourceOverrideScope(resourceId)
    : companyOverrideScope(companyId);
  const service = paymentService(req.scope);
  if (req.method === "POST") {
    const input = parseInput(
      z.object({ overrides: paymentOverridesSchema }).strict(),
      req.body,
    );
    await req.scope
      .resolve(Modules.LOCKING)
      .execute(paymentPolicyLock(companyId), async () => {
        const [[catalog], [legacy], [previous]] = await Promise.all([
          service.listPaymentShopCatalogs(
            { scope: "shop" },
            { order: { version: "DESC" }, take: 1 },
          ),
          service.listCompanyPaymentPolicies({ company_id: companyId }),
          service.listPaymentPolicyOverrides(
            { scope },
            { order: { version: "DESC" }, take: 1 },
          ),
        ]);
        const methods = [
          ...parseInput(catalogMethodsSchema, catalog?.methods ?? []),
          ...parseInput(paymentMethodsSchema, legacy?.methods ?? []),
        ];
        const known = new Map(methods.map((m) => [m.code, m]));
        const enabled = new Set((await enabledProviders(req)).map((p) => p.id));
        for (const rule of input.overrides) {
          const method = known.get(rule.code);
          if (!method)
            throw new MedusaError(
              MedusaError.Types.INVALID_DATA,
              `Unknown payment option: ${rule.code}`,
            );
          if (rule.enabled && hasUnavailableProvider(method, enabled))
            throw new MedusaError(
              MedusaError.Types.INVALID_DATA,
              "Cannot enable an unavailable native payment provider",
            );
        }
        if (resourceId)
          await paymentResource(req.scope, companyId, resourceId, true);
        const values = {
          scope,
          company_id: companyId,
          resource_id: resourceId ?? null,
          overrides: input.overrides,
          version: (previous?.version ?? 0) + 1,
          changed_by: actor(req),
        };
        await service.createPaymentPolicyOverrides(values);
      });
  }
  const [override] = await service.listPaymentPolicyOverrides(
    { scope },
    { order: { version: "DESC" }, take: 1 },
  );
  return res.json({
    override: override ?? {
      scope,
      company_id: companyId,
      resource_id: resourceId ?? null,
      overrides: [],
      version: 0,
    },
    effective: await getPaymentPolicy(req.scope, companyId, resourceId),
  });
}
