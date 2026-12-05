import { negotiationFeatures } from "./features";
import { Modules } from "@medusajs/framework/utils";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "@medusajs/framework/zod";
import { service } from "./context";
import { defaultQuoteSettings } from "./quote-policy";
import { conflict } from "./policy";
export async function getQuoteSettings(scope: any) {
  const [row] = await service(scope).listQuoteSettings(
    { id: "default" },
    { take: 1 },
  );
  const features = negotiationFeatures(scope);
  return {
    merchant_initiated:
      features.merchant &&
      (row?.merchant_initiated ?? defaultQuoteSettings.merchant_initiated),
    customer_initiated: features.customer && (row?.customer_initiated ?? true),
  };
}
export async function quoteSettings(req: MedusaRequest, res: MedusaResponse) {
  if (req.method === "POST") {
    const parsed = z
      .object({
        merchant_initiated: z.boolean(),
        customer_initiated: z.boolean(),
      })
      .strict()
      .safeParse(req.body);
    if (!parsed.success)
      conflict("Provide merchant_initiated and customer_initiated booleans");
    await req.scope
      .resolve<any>(Modules.LOCKING)
      .execute("quote-settings", async () => {
        const [existing] = await service(req.scope).listQuoteSettings(
          { id: "default" },
          { take: 1 },
        );
        if (existing)
          await service(req.scope).updateQuoteSettings({
            id: "default",
            ...parsed.data,
          });
        else
          await service(req.scope).createQuoteSettings({
            id: "default",
            ...parsed.data,
          });
      });
  }
  return res.json({ quote_settings: await getQuoteSettings(req.scope) });
}
