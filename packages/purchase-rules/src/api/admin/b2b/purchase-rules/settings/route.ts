import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { resolvePurchaseRulesAdminActor } from "../../../../../lib/authorize-admin";
import {
  purchaseRulesEnabled,
  setPurchaseRulesEnabled,
} from "../../../../../lib/settings";
const settingsSchema = z.object({ enabled: z.boolean() }).strict();
/** Reads remain available after deactivation; identity is rechecked on every call. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  await resolvePurchaseRulesAdminActor(req);
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ enabled: await purchaseRulesEnabled(req.scope) });
}
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  await resolvePurchaseRulesAdminActor(req);
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Use { enabled: boolean }",
    );
  await setPurchaseRulesEnabled(parsed.data.enabled, req.scope);
  res.setHeader("Cache-Control", "private, no-store");
  res.json({ enabled: await purchaseRulesEnabled(req.scope) });
}
