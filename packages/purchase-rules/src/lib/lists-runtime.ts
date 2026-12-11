import { isUniqueViolation } from "./concurrency";
import { purchaseRulesEnabled } from "./settings";
import { createHash } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { decimal } from "./policy";
import {
  rules,
  requirePurchaseRulesActor,
  type PurchaseRulesActor,
} from "./runtime";
import { resolveRule, type RuleVersion, latestRules } from "./rule-lists";
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,120}$/);
export const writeRuleSchema = z
  .object({
    rule_key: id,
    name: z.string().trim().min(1).max(200),
    kind: z.enum(["quantity", "amount"]),
    product_id: id.nullable(),
    currency_code: z
      .string()
      .regex(/^[a-z]{3}$/)
      .nullable(),
    audience: z.enum(["default", "all_b2b", "groups", "companies"]),
    audience_ids: z.array(id).max(1000),
    value: z
      .union([
        z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d{1,12})?$/),
        z.number().finite().nonnegative(),
      ])
      .nullable(),
    expected_version: z.number().int().min(0).max(2147483646),
    reason: z.string().trim().min(1).max(1000),
    request_key: z.string().regex(/^[a-zA-Z0-9_.:-]{1,150}$/),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (
      (r.kind === "quantity" && (!r.product_id || r.currency_code !== null)) ||
      (r.kind === "amount" && (r.product_id !== null || !r.currency_code))
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Quantity requires product only; amount requires currency only",
      });
    if (
      r.audience === "default" || r.audience === "all_b2b"
        ? r.audience_ids.length !== 0
        : r.audience_ids.length === 0
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Groups/companies require targets; default/all B2B have no target IDs",
      });
  });
function decodeRows(rows: Array<Record<string, unknown>>): RuleVersion[] {
  return rows.map(
    (row) =>
      ({
        ...row,
        audience_ids: (row.audience_ids as { ids: string[] }).ids,
      }) as RuleVersion,
  );
}
export async function allRuleVersions(
  container: MedusaContainer,
  ruleKey?: string,
): Promise<RuleVersion[]> {
  const rows = await rules(container).listPurchaseRuleVersions(
    ruleKey ? { rule_key: ruleKey } : {},
    { take: null, order: { version: "DESC" } },
  );
  return decodeRows(rows as unknown as Array<Record<string, unknown>>);
}
export async function currentRuleVersions(
  container: MedusaContainer,
  filter: import("../modules/purchase-rules/service").RuleReadFilter = {},
) {
  return decodeRows(await rules(container).listCurrentRules(filter));
}
export async function companyRuleContext(
  container: MedusaContainer,
  companyId: string,
) {
  const core = container.resolve<{
    getCompanyGroupIds(id: string): Promise<string[]>;
  }>("b2b_core");
  return {
    company_id: companyId,
    group_ids: await core.getCompanyGroupIds(companyId),
  };
}
export async function effectiveQuantity(
  container: MedusaContainer,
  companyId: string,
  productId: string,
) {
  if (!(await purchaseRulesEnabled(container)))
    return {
      value: "1",
      source: "none",
      rule_key: null,
      policy_version: null,
      enabled: false,
    };
  return {
    enabled: true,
    ...resolveRule(
      {
        ...(await companyRuleContext(container, companyId)),
        kind: "quantity",
        product_id: productId,
      },
      await currentRuleVersions(container, {
        kind: "quantity",
        product_ids: [productId],
      }),
    ),
  };
}
export async function writeRule(
  container: MedusaContainer,
  raw: z.infer<typeof writeRuleSchema> & PurchaseRulesActor,
) {
  const { actor_id, actor_type, ...body } = raw;
  const actor = await requirePurchaseRulesActor(container, {
    actor_id,
    actor_type,
  });
  if (!(await purchaseRulesEnabled(container)))
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Purchase Rules is disabled; history remains available",
    );
  const parsed = writeRuleSchema.safeParse(body);
  if (!parsed.success)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.error.message);
  const input = parsed.data;
  if (input.audience !== "default" && input.rule_key.startsWith("default_"))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "default_ is a reserved rule key prefix",
    );
  if (input.audience === "default")
    input.rule_key =
      "default_" +
      createHash("sha256")
        .update(
          JSON.stringify([input.kind, input.product_id, input.currency_code]),
        )
        .digest("hex");
  const value =
    input.value === null ? null : decimal(input.value, "rule value").toFixed();
  if (
    input.kind === "quantity" &&
    value !== null &&
    (!decimal(value).isInteger() ||
      decimal(value).lt(1) ||
      decimal(value).gt(Number.MAX_SAFE_INTEGER))
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Minimum quantity must be a positive safe integer",
    );
  const record = {
    ...input,
    value,
    audience_ids: [...new Set(input.audience_ids)].sort(),
  };
  const fingerprint = createHash("sha256")
    .update(JSON.stringify({ ...record, ...actor }))
    .digest("hex");
  const svc = rules(container);
  const [prior] = await svc.listPurchaseRuleVersions(
    { request_key: input.request_key },
    { take: 1 },
  );
  if (prior) {
    if (prior.fingerprint !== fingerprint)
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Request key used with different input",
      );
    return prior;
  }
  if (input.product_id) {
    const { data } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "product",
        fields: ["id"],
        filters: { id: input.product_id },
      });
    if (!data.length)
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Product not found");
  }
  const core = container.resolve<{
    retrieveCompany(id: string): Promise<unknown>;
    retrieveCompanyGroup(id: string): Promise<unknown>;
  }>("b2b_core");
  for (const target of input.audience_ids)
    if (input.audience === "companies") await core.retrieveCompany(target);
    else if (input.audience === "groups")
      await core.retrieveCompanyGroup(target);
  const [current] = await svc.listPurchaseRuleVersions(
    { rule_key: input.rule_key },
    { take: 1, order: { version: "DESC" } },
  );
  if ((current?.version ?? 0) !== input.expected_version)
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "Rule changed; reload before saving",
    );
  // A key identifies one rule dimension/audience. New targeting must use a new key,
  // preventing concurrent versions from silently repurposing an audited list.
  if (
    current &&
    (current.kind !== input.kind ||
      current.product_id !== input.product_id ||
      current.currency_code !== input.currency_code ||
      current.audience !== input.audience)
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Create another list to change rule kind, product, currency or audience",
    );
  try {
    const { expected_version, ...stored } = record;
    return await svc.createPurchaseRuleVersions({
      ...stored,
      audience_ids: { ids: stored.audience_ids },
      ...actor,
      fingerprint,
      version: expected_version + 1,
    });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const [replay] = await svc.listPurchaseRuleVersions(
      { request_key: input.request_key },
      { take: 1 },
    );
    if (replay?.fingerprint === fingerprint) return replay;
    const [newest] = await svc.listPurchaseRuleVersions(
      { rule_key: input.rule_key },
      { take: 1, order: { version: "DESC" } },
    );
    if (newest && newest.version > input.expected_version)
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Concurrent rule change; reload before saving",
      );
    throw error;
  }
}
export type QuantityItem = { variant_id: string | null; quantity: number };
/** Product quantity is summed across all variants; no implicit corrections. */
export async function evaluateQuantities(
  container: MedusaContainer,
  companyId: string,
  items: readonly QuantityItem[],
) {
  const ids = [
    ...new Set(
      items.map((i) => i.variant_id).filter((id): id is string => !!id),
    ),
  ];
  const { data } = ids.length
    ? await container.resolve(ContainerRegistrationKeys.QUERY).graph({
        entity: "product_variant",
        fields: ["id", "product_id"],
        filters: { id: ids },
      })
    : { data: [] };
  const products = new Map(data.map((v) => [v.id, v.product_id as string]));
  const totals = new Map<string, number>();
  for (const item of items) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "A positive integer quantity is required",
      );
    if (!item.variant_id) continue; // Native merchant custom lines have no product rule.
    const product = products.get(item.variant_id);
    if (!product)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Product variant not found",
      );
    const quantity = (totals.get(product) ?? 0) + item.quantity;
    if (!Number.isSafeInteger(quantity))
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Unsafe aggregate quantity",
      );
    totals.set(product, quantity);
  }
  const enabled = await purchaseRulesEnabled(container);
  const [context, rows] = await Promise.all([
    companyRuleContext(container, companyId),
    enabled
      ? currentRuleVersions(container, {
          kind: "quantity",
          product_ids: [...totals.keys()],
        })
      : Promise.resolve([]),
  ]);
  return [...totals].map(([product_id, quantity]) => {
    const rule = resolveRule(
      { ...context, kind: "quantity", product_id },
      rows,
    );
    return {
      product_id,
      quantity,
      minimum_quantity: Number(rule.value),
      enabled,
      allowed: quantity >= Number(rule.value),
      aggregation: "product_all_variants" as const,
      ...rule,
    };
  });
}
export async function validateCartQuantities(
  container: MedusaContainer,
  companyId: string,
  items: readonly QuantityItem[],
) {
  const quantities = await evaluateQuantities(container, companyId, items);
  const refused = quantities.find((q) => !q.allowed);
  if (refused)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `Product ${refused.product_id} requires minimum quantity ${refused.minimum_quantity}; received ${refused.quantity} (rule ${refused.rule_key ?? "default"}, version ${refused.policy_version ?? 0})`,
      "purchase_quantity_not_met",
    );
  return quantities;
}
export { latestRules };
