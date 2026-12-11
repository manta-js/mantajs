import type { MedusaContainer } from "@medusajs/framework/types";
type LinkedDraft = { id: string; company_id: string; origin: string; stage: string };
type Engine = { negotiationFeatures?: Set<string>; listPropositions?: (filter: Record<string, unknown>, config: Record<string, unknown>) => Promise<LinkedDraft[]> };
/** A draft's existing negotiation owns deletion/conversion. This is display
 * context only; the transaction policies continue to authorize every mutation. */
export async function companyDraftManagement(scope: MedusaContainer, draftId: string, companyId: string) {
  if (!scope.hasRegistration?.("b2b_proposition_management")) return undefined;
  const engine = scope.resolve<Engine | undefined>("b2b_proposition_management", { allowUnregistered: true });
  if (!engine?.listPropositions) return undefined;
  const [linked] = await engine.listPropositions({ draft_order_id: draftId }, { take: 1, select: ["id", "company_id", "origin", "stage"] });
  if (!linked) return undefined;
  if (linked.company_id !== companyId) return { bound: true, locked: true };
  const family = linked.origin === "merchant" && engine.negotiationFeatures?.has("sales-proposals") ? "sales-proposals"
    : linked.origin === "customer" && engine.negotiationFeatures?.has("quotation") ? "quote-requests" : undefined;
  return { bound: true, locked: linked.stage !== "preparation", ...(family ? { path: `/b2b/${family}/${encodeURIComponent(linked.id)}` } : {}) };
}
