import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { b2b, service } from "./context";
/** Sales Proposals owns the Company Draft publication boundary. Personal drafts
 * and installations without that facade retain native Medusa conversion. */
export async function assertPrivateDraftConversion(scope: MedusaContainer, draftId: string) {
  if (!service(scope).negotiationFeatures?.has("sales-proposals")) return;
  const [binding] = await b2b(scope).listOrderContexts({ order_id: draftId }, { take: 1 });
  if (binding)
    throw new MedusaError(MedusaError.Types.FORBIDDEN,
      "Publish this Company draft as a sales proposal before converting it to an order",
      "sales_proposal_publication_required");
}
