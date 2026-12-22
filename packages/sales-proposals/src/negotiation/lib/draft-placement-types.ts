import type { MedusaContainer } from "@medusajs/framework/types";
export type DraftPlacementReceipt = string | number | boolean | null | readonly DraftPlacementReceipt[] | { readonly [key: string]: DraftPlacementReceipt };
export type DraftPlacementInput = Readonly<{
 schema_version: 1; operation: "draft.complete"; resource_reference: Readonly<{ type: "draft_order"; id: string }>; cart_id: null;
 company_id: string; customer_id: string; actor: Readonly<{ type: "customer"; id: string }>;
 proposition_id: string; resource_revision: number; acceptance_id: string; idempotency_key: string;
}>;
export type DraftPlacementContext = { readonly container: MedusaContainer };
export type DraftPlacementExtension = {
 readonly id: string;
 readonly placementApproval?: true;
 validateDraftPlacement(input: DraftPlacementInput, context: DraftPlacementContext): Promise<void> | void;
 prepareDraftPlacement(input: DraftPlacementInput, context: DraftPlacementContext): Promise<DraftPlacementReceipt | undefined> | DraftPlacementReceipt | undefined;
 completeDraftPlacement(input: { receipt: DraftPlacementReceipt; order_id: string; idempotency_key: string }, context: DraftPlacementContext): Promise<void> | void;
 compensateDraftPlacement(input: { receipt: DraftPlacementReceipt; idempotency_key: string }, context: DraftPlacementContext): Promise<void> | void;
};
