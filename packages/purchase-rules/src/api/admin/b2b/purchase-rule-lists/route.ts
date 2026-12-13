import { purchaseRulesEnabled } from "../../../../lib/settings";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { resolvePurchaseRulesAdminActor } from "../../../../lib/authorize-admin";
import {
  allRuleVersions,
  currentRuleVersions,
  latestRules,
  writeRule,
  writeRuleSchema,
} from "../../../../lib/lists-runtime";
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  await resolvePurchaseRulesAdminActor(req);
  const limit = Number(req.query.limit ?? 20),
    offset = Number(req.query.offset ?? 0);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isInteger(offset) ||
    offset < 0
  )
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid pagination");
  const versions =
    typeof req.query.rule_key === "string"
      ? await allRuleVersions(req.scope, req.query.rule_key)
      : await currentRuleVersions(req.scope);
  const publicRule = (r: (typeof versions)[number]) => ({
    rule_key: r.rule_key,
    name: r.name,
    kind: r.kind,
    product_id: r.product_id,
    variant_id: r.variant_id ?? null,
    currency_code: r.currency_code,
    audience: r.audience,
    audience_ids: r.audience_ids,
    value: r.value,
    version: r.version,
  });
  const rows = latestRules(versions)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(publicRule);
  if (typeof req.query.rule_key === "string") {
    const history = versions
      .filter((r) => r.rule_key === req.query.rule_key)
      .sort((a, b) => b.version - a.version);
    res.setHeader("Cache-Control", "private, no-store");
    res.json({
      history: history.slice(offset, offset + limit),
      count: history.length,
      limit,
      offset,
    });
    return;
  }
  res.setHeader("Cache-Control", "private, no-store");
  res.json({
    enabled: await purchaseRulesEnabled(req.scope),
    rules: rows.slice(offset, offset + limit),
    count: rows.length,
    limit,
    offset,
  });
}
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const actor = await resolvePurchaseRulesAdminActor(req);
  const parsed = writeRuleSchema.safeParse(req.body);
  if (!parsed.success)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.error.message);
  const rule = await writeRule(req.scope, { ...parsed.data, ...actor });
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ rule });
}
