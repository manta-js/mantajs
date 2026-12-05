import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { normalizeStorePath } from "@mantajs/core/lib/policy";
import { paymentService } from "./policy";
import { getOrderSchedule, reconcileOrderSchedule } from "./order-schedule";
import { getBankTransferState } from "./bank-transfer";
export async function fulfillmentPaymentPolicy(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  if (req.method !== "POST") return next();
  const match = normalizeStorePath(req.originalUrl).match(
    /^\/admin\/(?:b2b\/)?orders\/([^/]+)\/fulfillments(?:\/[^/]+\/shipments)?$/i,
  );
  if (!match) return next();
  const [schedule] = await paymentService(req.scope).listOrderPaymentSchedules({
    order_id: match[1],
  });
  if (schedule) await reconcileOrderSchedule(req.scope, match[1]);
  const bank = await getBankTransferState(req.scope, match[1]);
  if (bank && !bank.preparation_allowed)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, bank.message);
  if (!schedule) return next();
  const view = await getOrderSchedule(req.scope, match[1]);
  if (
    view.schedule.status === "canceled" ||
    ((view.schedule.snapshot as any).release === "paid" &&
      view.totals.remaining > 0)
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "The accepted payment terms require settled funds before fulfillment",
    );
  return next();
}
