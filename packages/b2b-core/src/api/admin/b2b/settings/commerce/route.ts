import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { body } from "../../../../../lib/admin";
import { core } from "../../../../../lib/context";
import {
  commerceSettingsBody,
  readCommerceSettings,
} from "../../../../../lib/commerce-settings";
import { updateCommerceSettingsWorkflow } from "../../../../../workflows/commerce-settings";

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  return res.json({ commerce: await readCommerceSettings(core(req.scope)) });
}

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { mode } = body(commerceSettingsBody, req);
  const { result } = await updateCommerceSettingsWorkflow(req.scope).run({
    input: { mode },
  });
  return res.json({ commerce: result });
}
