import { container } from "@medusajs/framework";
import { MedusaError } from "@medusajs/framework/utils";
import { registerDraftOwner } from "@mantajs/core/lib/draft-owner";
import type PropositionManagementService from "../modules/b2b-proposition-management/service";
import { getQuoteSettings } from "../negotiation/lib/quote-settings";

registerDraftOwner(container, {
  id: "sales_proposals",
  policy: "proposition-management",
  async capabilities(scope) {
    const { customer_initiated: quote, assistance, merchant_cart, changes, merchant_initiated: merchant } =
      await getQuoteSettings(scope);
    return {
      enabled: quote || assistance || merchant || merchant_cart,
      canInitiate: quote,
      assistance,
      messages: true,
      changes,
      merchant,
    };
  },
  async management(scope, draftId, companyId) {
    const service = scope.resolve<PropositionManagementService>(
      "b2b_proposition_management",
    );
    const [row] = await service.listPropositions(
      { draft_order_id: draftId },
      { take: 1 },
    );
    const sharing_enabled = !!row?.source_cart_id || (await getQuoteSettings(scope)).merchant_initiated;
    if (!row) return { sharing_enabled };
    if (row.company_id !== companyId) return { bound: true, locked: true };
    return {
      bound: true,
      locked: row.stage !== "preparation",
      sharing_enabled,
      path: "/b2b/sales-proposals/" + encodeURIComponent(row.id),
    };
  },
  async transfer(scope, companyId, cartId) {
    const service = scope.resolve<PropositionManagementService>(
      "b2b_proposition_management",
    );
    const [row] = await service.listCartTransfers(
      { company_id: companyId, source_cart_id: cartId, state: "committed" },
      { take: 1, order: { created_at: "ASC" } },
    );
    if (
      !row?.hold_committed_at ||
      row.company_id !== companyId ||
      row.source_cart_id !== cartId
    )
      return null;
    return row;
  },
  async verify(scope, companyId, draftId, actor, snapshot) {
    const propositionId = snapshot?.proposition_id;
    const revision = snapshot?.revision;
    if (
      typeof propositionId !== "string" ||
      !propositionId ||
      typeof revision !== "number" ||
      !Number.isInteger(revision) ||
      revision < 1
    )
      return false;
    const negotiation = scope.resolve<PropositionManagementService>(
      "b2b_proposition_management",
    );
    const [proposition] = await negotiation.listPropositions(
      {
        id: propositionId,
        company_id: companyId,
        draft_order_id: draftId,
      },
      { take: 1 },
    );
    // Confirmation writes the context just before its commercial commit. A
    // concurrent reader must fail closed without demoting an already ready
    // journal while that linked proposition is still awaiting its commit.
    if (
      proposition?.id === propositionId &&
      proposition.company_id === companyId &&
      proposition.draft_order_id === draftId &&
      proposition.revision === revision &&
      proposition.status === "published" &&
      !proposition.confirmed_by &&
      !proposition.confirmed_at &&
      (proposition.order_id == null || proposition.order_id === draftId)
    )
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "The linked commercial confirmation is not committed; retry after it completes",
        "cart_draft_confirmation_in_progress",
      );
    if (
      !proposition ||
      proposition.id !== propositionId ||
      proposition.company_id !== companyId ||
      proposition.draft_order_id !== draftId ||
      proposition.order_id !== draftId ||
      !["confirmed", "cancelled"].includes(proposition.status) ||
      proposition.confirmed_by !== actor ||
      !proposition.confirmed_at ||
      proposition.revision !== revision ||
      !Array.isArray(proposition.history) ||
      !proposition.history.some(
        (entry: any) =>
          entry.action === "confirmed" &&
          entry.actor_id === actor &&
          entry.revision === revision,
      )
    )
      return false;
    return true;
  },
});
