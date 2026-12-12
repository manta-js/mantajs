import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { core } from "../../../../lib/context";
import { readCommerceSettings } from "../../../../lib/commerce-settings";

/** Buyer readers need the presentation mode without settings permissions. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const { mode } = await readCommerceSettings(core(req.scope));
  return res.json({ commerce: { mode } });
}
