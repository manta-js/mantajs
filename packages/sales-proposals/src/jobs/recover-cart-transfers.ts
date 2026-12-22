import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { medusaTransferPorts } from "../negotiation/lib/cart-transfer";
import { recoverTransfers } from "../negotiation/lib/cart-transfer-saga";

/** Bounded recovery pass over interrupted Cart transfers. Same locks, lease and fencing
 * as an HTTP drive; needs_recovery and conflict_detected are never selected. No payment,
 * no order conversion, no notification: the outbox row is recorded, not sent. */
export default async function recoverCartTransfersJob(
  container: MedusaContainer,
) {
  const logger = container.resolve<any>(ContainerRegistrationKeys.LOGGER);
  const report = await recoverTransfers(medusaTransferPorts(container), {
    limit: 25,
  });
  if (report.scanned === 0) return;
  // Counts and IDs only: no snapshot or customer data in logs.
  logger.info(
    `b2b cart transfer recovery: scanned=${report.scanned} settled=${report.settled} busy=${report.busy} attention=${report.attention} pending=${report.pending} errors=${report.errors.length}`,
  );
  for (const e of report.errors)
    logger.warn(`b2b cart transfer recovery failed: ${e.id} ${e.code}`);
}

export const config = {
  name: "b2b-recover-cart-transfers",
  schedule: "* * * * *",
};
