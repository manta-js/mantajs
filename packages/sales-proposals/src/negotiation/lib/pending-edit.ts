import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { assertPropositionLease } from "./lease";

/** Must precede financial preparation/conversion, while native edits share this lease. */
export async function assertNoPendingNativeEdit(
  scope: MedusaContainer,
  p: any,
) {
  await assertPropositionLease(p.id);
  const changes = await scope.resolve<any>(Modules.ORDER).listOrderChanges({
    order_id: p.draft_order_id,
    status: ["pending", "requested"],
  });
  if (changes.length)
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "Finish or cancel the native draft editing before accepting this offer",
      "draft_edit_pending",
    );
}
