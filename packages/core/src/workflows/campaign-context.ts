import { generateEntityId, MedusaError, Modules } from "@medusajs/framework/utils";
import { createStep, createWorkflow, StepResponse, WorkflowResponse, transform, when } from "@medusajs/framework/workflows-sdk";
import { createCampaignsWorkflow, createPromotionsWorkflow } from "@medusajs/medusa/core-flows";
import { core } from "../lib/context";

/** Reserve the server-generated native ID before the native transaction commits.
 * This keeps even a just-created empty business campaign out of the B2C list.
 * Medusa's pinned createCampaigns step forwards this trusted ID to its DML model. */
const b2bReserveCampaignContextStep = createStep("b2b-reserve-campaign-context", async (input: any, { container }) => {
  const campaign = { ...input.campaign, id: generateEntityId(undefined, "procamp") };
  const context = await core(container).createCampaignContexts({ campaign_id: campaign.id, commerce_type: "b2b" });
  return new StepResponse({ ...input, campaign }, { id: context.id, campaign_id: campaign.id });
}, async (context: { id: string; campaign_id: string } | undefined, { container }) => {
  if (!context) return;
  // If a downstream native compensation failed, retain the business marker.
  // Removing it while the native campaign is still live would expose it as B2C.
  const live = await container.resolve(Modules.PROMOTION).listCampaigns({ id: [context.campaign_id] }, { take: 1, select: ["id"] });
  if (live.length)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Campaign rollback is incomplete; its business context is retained for retry");
  await core(container).deleteCampaignContexts(context.id);
});

/** The context participates in native campaign compensation and is removed only
 * after native campaign rollback, so no intermediate state becomes personal. */
export const b2bCreateCampaignWorkflow = createWorkflow("b2b-create-campaign", (input: any) => {
  const reserved = b2bReserveCampaignContextStep(input);
  const campaigns = createCampaignsWorkflow.runAsStep({ input: transform(reserved, (input: any) => ({
    campaignsData: [input.campaign], additional_data: input.additional_data,
  })) });
  return new WorkflowResponse(transform(campaigns, (campaigns: any) => campaigns[0]));
});

/** Inline campaign creation uses the same durable, compensating workflow as the
 * dedicated campaign form; a failed promotion cannot leave a campaign orphan. */
export const b2bCreatePromotionWorkflow = createWorkflow("b2b-create-promotion", (input: any) => {
  const campaign = when("b2b-create-inline-campaign", input, (input: any) => !!input.promotion.campaign).then(() =>
    b2bCreateCampaignWorkflow.runAsStep({ input: transform(input, (input: any) => ({ campaign: input.promotion.campaign })) }),
  );
  const promotions = createPromotionsWorkflow.runAsStep({ input: transform({ input, campaign }, ({ input, campaign }: any) => {
    const { campaign: _inlineCampaign, ...promotion } = input.promotion;
    if (campaign) promotion.campaign_id = campaign.id;
    return { promotionsData: [promotion], additional_data: input.additional_data };
  }) });
  return new WorkflowResponse(promotions);
});
