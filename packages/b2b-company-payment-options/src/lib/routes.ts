import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { requireCompany } from "@mantajs/core/workflows";
import {
  getPaymentPolicy,
  paymentService,
  paymentMethodsSchema,
  paymentPolicyLock,
} from "./policy";
import { parseInput } from "./schedule";
import { resolveTemplateMethods } from "./term-templates";
const inputSchema = z
  .object({
    methods: z
      .array(
        z
          .object({
            code: z.string(),
            label: z.string(),
            provider_id: z.string(),
            kind: z.enum(["immediate", "deferred"]),
            instructions: z.string().optional(),
            terms: z.unknown().optional(),
            provider_data: z.unknown().optional(),
            template_id: z.string().optional(),
          })
          .strict(),
      )
      .max(20),
  })
  .strict();
export async function adminPaymentOptions(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const companyId = req.params.company_id;
  await req.scope.resolve<any>("b2b_core").retrieveCompany(companyId);
  if (req.method === "GET") {
    const [policy] = await paymentService(req.scope).listCompanyPaymentPolicies(
      { company_id: companyId },
    );
    return res.json({
      ...(await getPaymentPolicy(req.scope, companyId)),
      company_methods: policy?.methods ?? [],
    });
  }
  const parsed = parseInput(inputSchema, req.body);
  const methods = parseInput(
    paymentMethodsSchema,
    await resolveTemplateMethods(req.scope, parsed.methods),
  );
  await req.scope
    .resolve(Modules.LOCKING)
    .execute(paymentPolicyLock(companyId), async () => {
      const providers = await req.scope
        .resolve(Modules.PAYMENT)
        .listPaymentProviders({ is_enabled: true });
      const enabled = new Set(
        providers
          .filter((provider) => provider.is_enabled)
          .map((provider) => provider.id),
      );
      if (
        methods.some(
          (method) =>
            !enabled.has(method.provider_id) ||
            (method.terms?.installments ?? []).some(
              (i) => i.provider_id && !enabled.has(i.provider_id),
            ),
        )
      )
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Payment options must use registered enabled payment providers",
        );
      const svc = paymentService(req.scope);
      const [existing] = await svc.listCompanyPaymentPolicies({
        company_id: companyId,
      });
      const version = (existing?.version ?? 0) + 1;
      await svc.createCompanyPaymentAgreements({
        company_id: companyId,
        version,
        methods,
        granted_by: (req as any).auth_context?.actor_id ?? null,
      });
      if (existing)
        await svc.updateCompanyPaymentPolicies({
          id: existing.id,
          methods,
          version: existing.version + 1,
        });
      else
        await svc.createCompanyPaymentPolicies({
          company_id: companyId,
          methods,
          version: 1,
        });
    });
  return res.json(await getPaymentPolicy(req.scope, companyId));
}
export async function storePaymentOptions(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  await requireCompany(
    req.scope,
    req.params.company_id,
    (req as any).auth_context?.actor_id,
  );
  const resourceId = (req.query as any).resource_id;
  if (
    resourceId !== undefined &&
    (typeof resourceId !== "string" || !resourceId || resourceId.length > 200)
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid payment resource ID",
    );
  return res.json(
    await getPaymentPolicy(req.scope, req.params.company_id, resourceId),
  );
}
