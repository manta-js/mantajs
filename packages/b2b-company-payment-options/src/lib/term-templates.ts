import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { paymentService } from "./policy";
import { paymentTermsSchema, invalid, parseInput } from "./schedule";
const templateInput = z
  .object({
    code: z.string().regex(/^[a-z][a-z0-9_]{0,49}$/),
    label: z.string().trim().min(1).max(100),
    terms: paymentTermsSchema,
  })
  .strict();
export async function adminTermTemplates(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  if (req.method === "GET") {
    const templates = await paymentService(req.scope).listPaymentTermTemplates(
      {},
      { order: { code: "ASC", version: "DESC" }, take: 1000 },
    );
    return res.json({ templates });
  }
  const input = parseInput(templateInput, req.body);
  if (input.terms.template_id || input.terms.template_version)
    invalid("Template definitions may not refer to another template");
  const template = await req.scope
    .resolve(Modules.LOCKING)
    .execute(`payment-template:${input.code}`, async () => {
      const previous = await paymentService(req.scope).listPaymentTermTemplates(
        { code: input.code },
        { order: { version: "DESC" }, take: 1 },
      );
      return paymentService(req.scope).createPaymentTermTemplates({
        code: input.code,
        label: input.label,
        version: (previous[0]?.version ?? 0) + 1,
        terms: input.terms,
        created_by: (req as any).auth_context?.actor_id ?? null,
      });
    });
  return res.status(201).json({ template });
}
export async function resolveTemplateMethods(scope: any, methods: any[]) {
  const result = [] as any[];
  for (const method of methods) {
    if (!method.template_id) {
      result.push(method);
      continue;
    }
    const template = await paymentService(scope).retrievePaymentTermTemplate(
      method.template_id,
    );
    const { template_id, ...rest } = method;
    if (method.terms) invalid("Choose a template or inline terms, not both");
    const parsed = parseInput(paymentTermsSchema, template.terms);
    result.push({
      ...rest,
      terms: {
        ...parsed,
        template_id: template.id,
        template_version: template.version,
      },
    });
  }
  return result;
}
