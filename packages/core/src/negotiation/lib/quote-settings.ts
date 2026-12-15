import { negotiationFeatures } from "./features";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { configurationManagedInCode } from "../../lib/commerce-settings";
export async function getQuoteSettings(scope: any) {
  const features = negotiationFeatures(scope);
  return { merchant_initiated: features.merchant, customer_initiated: features.customer };
}
export async function quoteSettings(req: MedusaRequest, res: MedusaResponse) {
  if (req.method === "POST") return configurationManagedInCode();
  return res.json({ quote_settings: await getQuoteSettings(req.scope) });
}
