import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { refetchCampaign } from "@medusajs/medusa/api/admin/campaigns/helpers";
import { b2bCreateCampaignWorkflow } from "../../../../workflows/campaign-context";
export { GET } from "@medusajs/medusa/api/admin/campaigns/route";
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const { additional_data, ...campaign } = req.validatedBody as any;
  const { result } = await b2bCreateCampaignWorkflow(req.scope).run({ input: { campaign, additional_data } });
  return res.json({ campaign: await refetchCampaign(result.id, req.scope, req.queryConfig.fields) });
}
