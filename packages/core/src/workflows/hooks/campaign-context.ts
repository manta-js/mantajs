import { deleteCampaignsWorkflow } from "@medusajs/medusa/core-flows";
import { StepResponse } from "@medusajs/framework/workflows-sdk";
import { core } from "../../lib/context";

/** A native campaign deletion retires its Core context in the same workflow.
 * Restoring the native campaign during compensation also restores the context. */
deleteCampaignsWorkflow.hooks.campaignsDeleted(
  async ({ ids }, { container }) => {
    const contexts = await core(container).listCampaignContexts({ campaign_id: ids });
    const contextIds = contexts.map((context) => context.id);
    if (contextIds.length) await core(container).softDeleteCampaignContexts(contextIds);
    return new StepResponse(undefined, contextIds);
  },
  async (ids: string[] | undefined, { container }) => {
    if (ids?.length) await core(container).restoreCampaignContexts(ids);
  },
);
