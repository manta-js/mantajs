import { MedusaError } from "@medusajs/framework/utils";
import { lifecycleOf } from "./lifecycle";

type Draft = { version: number; b2b_context: { company_id: string }; draft_management?: { path?: string } };
type Proposition = { id: string; company_id: string; revision: number; status: string; origin: string; [key: string]: any };
/** Merchant-only observation. A private preparation has no public workspace
 * destination yet; it can still be published using its observed revision. */
export function draftProposalObservation(draft: Draft, proposition?: Proposition | null) {
  if (proposition && proposition.company_id !== draft.b2b_context.company_id)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Commercial record not found");
  const stage = proposition ? lifecycleOf(proposition).stage : undefined;
  return {
    proposition: proposition ? {
      id: proposition.id, revision: proposition.revision, status: proposition.status,
      origin: proposition.origin, stage,
      ...(stage !== "preparation" && proposition.stage !== "preparation" && draft.draft_management?.path ? { path: draft.draft_management.path } : {}),
    } : null,
    draft_version: draft.version,
  };
}
