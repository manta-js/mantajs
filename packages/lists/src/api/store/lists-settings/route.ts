import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { getSettings } from "../../../lib/settings";

/** Publishable-key protected shop capabilities. Never expose persisted settings
 * identifiers, timestamps, customer/Company data or privileged Admin metadata. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const settings = await getSettings(req.scope);
  res.setHeader("Cache-Control", "no-store");
  return res.json({ settings: {
    enabled: settings.enabled,
    personal_enabled: settings.personal_enabled,
    company_enabled: settings.company_enabled,
    templates_enabled: settings.templates_enabled,
  } });
}
