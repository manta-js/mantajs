import type { MedusaContainer } from "@medusajs/framework/types";
import { delegation, draftOwner } from "./draft-owner";

export async function companyDraftManagement(
  scope: MedusaContainer,
  draftId: string,
  companyId: string,
) {
  const owner = draftOwner(scope);
  const link = await delegation(scope, draftId);
  if (link && link.owner !== owner?.id) return { bound: true, locked: true };
  const result = await owner?.management(scope, draftId, companyId);
  return link && !result?.bound ? { bound: true, locked: true } : result;
}
