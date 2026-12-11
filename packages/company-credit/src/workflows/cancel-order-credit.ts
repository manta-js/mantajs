import { cancelOrderWorkflow } from "@medusajs/medusa/core-flows";
import { StepResponse } from "@medusajs/framework/workflows-sdk";
import type { CancellationReceipt } from "../lib/cancel-flow";
import { creditService } from "./steps";

/** Native cancellation only refunds this plugin's completed checkout debits. */
cancelOrderWorkflow.hooks.orderCanceled(
  async ({ order }, { container }) => {
    const receipts = await creditService(container).cancelOrderCredit(order.id);
    return new StepResponse(undefined, receipts);
  },
  async (receipts: CancellationReceipt[] | undefined, { container }) => {
    if (receipts?.length) await creditService(container).reverseCancelledOrderCredit(receipts);
  },
);
