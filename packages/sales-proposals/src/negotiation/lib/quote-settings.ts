import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import type PropositionService from "../../modules/b2b-proposition-management/service";
import { salesOptions } from "./options";

const id = "sales_proposals_store";
const schema = z.object({
  merchant_initiated: z.boolean(),
  customer_initiated: z.boolean(),
  assistance: z.boolean(),
  merchant_cart: z.boolean().default(false),
  changes: z.boolean(),
});
const settingsService = (scope: MedusaContainer) =>
  scope.resolve<PropositionService>("b2b_proposition_management");

export async function getQuoteSettings(scope: MedusaContainer) {
  const [stored] = await settingsService(scope).listQuoteSettings({ id }, { take: 1 });
  if (stored) return schema.parse(stored);
  const { merchant, quote, assistance, merchant_cart, changes } = salesOptions(scope);
  return { merchant_initiated: merchant, customer_initiated: quote, assistance, merchant_cart, changes };
}

export async function quoteSettings(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method === "POST") {
    const input = schema.extend({ merchant_cart: z.boolean() }).strict().safeParse(req.body);
    if (!input.success)
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Provide all five Sales Proposals settings as booleans");
    const svc = settingsService(req.scope);
    await req.scope.resolve(Modules.LOCKING).execute("sales-proposals:store-settings", async () => {
      const [current] = await svc.listQuoteSettings({ id }, { take: 1 });
      const values = { id, ...input.data };
      if (current) await svc.updateQuoteSettings(values);
      else await svc.createQuoteSettings(values);
    });
  }
  return res.json({ sales_proposals: await getQuoteSettings(req.scope) });
}
