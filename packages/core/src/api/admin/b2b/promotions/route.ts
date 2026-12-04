import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { refetchPromotion } from "@medusajs/medusa/api/admin/promotions/helpers";
import { b2bCreatePromotionWorkflow } from "../../../../workflows/campaign-context";
export { GET } from "@medusajs/medusa/api/admin/promotions/route";
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { additional_data, ...promotion } = req.validatedBody as any;
  const { result } = await b2bCreatePromotionWorkflow(req.scope).run({ input: { promotion, additional_data } });
  return res.json({ promotion: await refetchPromotion(result[0].id, req.scope, req.queryConfig.fields) });
}
