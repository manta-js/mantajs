import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import {
  createRemoteLinkStep,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows";
import { Modules } from "@medusajs/framework/utils";

type AppliedPromotionLine = {
  adjustments?: { promotion_id?: string | null }[] | null;
};

/** Persisted fields selected below; the generic graph entry does not infer a DTO. */
type AppliedDraftPromotionProjection = {
  id: string;
  promotions?: { id: string }[] | null;
  items?: AppliedPromotionLine[] | null;
  shipping_methods?: AppliedPromotionLine[] | null;
};

/** Restore relations for promotions already applied by native createOrderWorkflow.
 * Native draft edits use these relations to decide whether to refresh adjustments.
 * No eligibility or pricing calculation is performed here. */
export const b2bLinkAppliedDraftPromotionsWorkflow = createWorkflow(
  "b2b-link-applied-draft-promotions",
  (input: { order_id: string }) => {
    const { data: order } = useQueryGraphStep({
      entity: "order",
      filters: { id: input.order_id },
      fields: [
        "id",
        "items.adjustments.promotion_id",
        "shipping_methods.adjustments.promotion_id",
        "promotions.id",
      ],
      options: { isList: false, throwIfKeyNotFound: true },
    }).config({ name: "b2b-query-draft-applied-promotions" });
    const missingLinks = transform(
      { order },
      ({ order }: { order: AppliedDraftPromotionProjection }) => {
        const existing = new Set(
          order.promotions?.map((promotion) => promotion.id),
        );
        const applied = new Set<string>();
        for (const line of [
          ...(order.items ?? []),
          ...(order.shipping_methods ?? []),
        ]) {
          for (const adjustment of line.adjustments ?? []) {
            if (adjustment.promotion_id) applied.add(adjustment.promotion_id);
          }
        }
        return [...applied]
          .filter((id) => !existing.has(id))
          .map((id) => ({
            [Modules.ORDER]: { order_id: order.id },
            [Modules.PROMOTION]: { promotion_id: id },
          }));
      },
    );
    // Native compensation dismisses exactly this newly created set.
    const linked = createRemoteLinkStep(missingLinks).config({
      name: "b2b-link-draft-applied-promotions",
    });
    return new WorkflowResponse(linked);
  },
);
