import { requireCampaignChannel } from "./campaign-segmentation";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  RuleType,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import {
  batchPromotionRulesWorkflow,
  updatePriceListsWorkflow,
} from "@medusajs/medusa/core-flows";
import { body } from "./admin";
import { core } from "./context";

export const companyTargetSchema = z.object({
  company_ids: z.array(z.string().min(1)).max(100).default([]),
  company_group_ids: z.array(z.string().min(1)).max(100).default([]),
}).strict();
const audienceSchema = companyTargetSchema
  .extend({
    commerce_types: z
      .array(z.enum(["b2c", "b2b"]))
      .min(1)
      .max(2)
      .optional(),
  })
  .strict();
async function validateCompanyTargets<T extends z.infer<typeof companyTargetSchema>>(
  req: MedusaRequest,
  audience: T,
) {
  audience.company_ids = [...new Set(audience.company_ids)];
  audience.company_group_ids = [...new Set(audience.company_group_ids)];
  const svc = core(req.scope);
  const [companies, groups] = await Promise.all([
    audience.company_ids.length
      ? svc.listCompanies(
          { id: audience.company_ids },
          { take: audience.company_ids.length, select: ["id"] },
        )
      : [],
    audience.company_group_ids.length
      ? svc.listCompanyGroups(
          { id: audience.company_group_ids },
          { take: audience.company_group_ids.length, select: ["id"] },
        )
      : [],
  ]);
  if (
    companies.length !== audience.company_ids.length ||
    groups.length !== audience.company_group_ids.length
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Choose existing companies and company groups",
    );
  return audience;
}

function validateAudience(req: MedusaRequest) {
  const audience = body(audienceSchema, req);
  if (audience.commerce_types) audience.commerce_types = [...new Set(audience.commerce_types)];
  if ((audience.company_ids.length || audience.company_group_ids.length) &&
      audience.commerce_types?.length === 1 && audience.commerce_types[0] === "b2c")
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Company availability requires business purchases");
  return validateCompanyTargets(req, audience);
}

export async function getCreateCompanyRules(req: MedusaRequest): Promise<Record<string, string[]>> {
  // The Core envelope is consumed before the native creation workflow runs.
  const input = (req.body as { additional_data?: { b2b_audience?: unknown } } | undefined)
    ?.additional_data?.b2b_audience;
  if (input === undefined) return {};

  const parsed = companyTargetSchema.safeParse(input);
  if (!parsed.success)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid company or company group selection");

  const { company_ids, company_group_ids } = await validateCompanyTargets(req, parsed.data);
  return {
    ...(company_ids.length ? { company_id: company_ids } : {}),
    ...(company_group_ids.length ? { company_group_ids } : {}),
  };
}

export async function priceListAudience(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const list = await req.scope
    .resolve(Modules.PRICING)
    .retrievePriceList(req.params.id, { relations: ["price_list_rules"] });
  const rules = Object.fromEntries(
    (list.price_list_rules ?? []).map((rule: any) => [
      rule.attribute,
      rule.value,
    ]),
  );
  if (req.method === "GET")
    return res.json({
      company_ids: rules.company_id ?? [],
      company_group_ids: rules.company_group_ids ?? [],
      commerce_types: rules.commerce_type ?? ["b2c", "b2b"],
    });
  const audience = await validateAudience(req);
  delete rules.company_id;
  delete rules.company_group_ids;
  if (audience.company_ids.length) rules.company_id = audience.company_ids;
  if (audience.company_group_ids.length)
    rules.company_group_ids = audience.company_group_ids;
  if (audience.commerce_types)
    rules.commerce_type = [...new Set(audience.commerce_types)];
  await updatePriceListsWorkflow(req.scope).run({
    input: { price_lists_data: [{ id: req.params.id, rules }] },
  });
  return res.json(audience);
}

export async function promotionAudience(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const { data } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "promotion",
      fields: [
        "id",
        "campaign_id",
        "rules.id",
        "rules.attribute",
        "rules.operator",
        "rules.values.value",
      ],
      filters: { id: req.params.id },
    });
  const promotion: any = data[0];
  if (!promotion)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Promotion not found");
  const managed = (promotion.rules ?? []).filter((rule: any) =>
    ["company_id", "company_group_ids", "commerce_type"].includes(
      rule.attribute,
    ),
  );
  if (req.method === "GET")
    return res.json({
      company_ids: managed
        .filter((r: any) => r.attribute === "company_id")
        .flatMap((r: any) => r.values.map((v: any) => v.value)),
      company_group_ids: managed
        .filter((r: any) => r.attribute === "company_group_ids")
        .flatMap((r: any) => r.values.map((v: any) => v.value)),
      commerce_types: managed
        .find((r: any) => r.attribute === "commerce_type")
        ?.values.map((v: any) => v.value) ?? ["b2c", "b2b"],
    });
  const audience = await validateAudience(req);
  if (promotion.campaign_id) {
    const restrictedToCompany = !!(audience.company_ids.length || audience.company_group_ids.length);
    const types = [...new Set(audience.commerce_types ?? managed.find((r: any) => r.attribute === "commerce_type")?.values.map((v: any) => v.value) ?? ["b2c", "b2b"])];
    const businessOnly = restrictedToCompany || (types.includes("b2b") && !types.includes("b2c"));
    await requireCampaignChannel(req, promotion.campaign_id, businessOnly ? "b2b" : "b2c");
  }
  const create = [
    { attribute: "company_id", values: audience.company_ids },
    { attribute: "company_group_ids", values: audience.company_group_ids },
    ...(audience.commerce_types
      ? [
          {
            attribute: "commerce_type",
            values: [...new Set(audience.commerce_types)],
          },
        ]
      : []),
  ]
    .filter((rule) => rule.values.length)
    .map((rule) => ({ ...rule, operator: "in" as const }));
  await batchPromotionRulesWorkflow(req.scope).run({
    input: {
      id: req.params.id,
      rule_type: RuleType.RULES,
      delete: managed
        .filter(
          (r: any) =>
            r.attribute !== "commerce_type" || audience.commerce_types,
        )
        .map((r: any) => r.id),
      create,
    },
  });
  return res.json(audience);
}
