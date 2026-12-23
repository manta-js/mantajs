import { storeCompanyId } from "@mantajs/core/extensions";
import type { AuthenticatedMedusaRequest } from "@medusajs/framework/http";
import type {
  MedusaContainer,
  ILockingModule,
} from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import {
  resolveApprovalActor,
  approvalService,
  approvalSnapshotHash,
  nativeCartCandidate,
  nativeDraftCandidate,
} from "../extensions";

import type { Placement } from "../lib/types";
export { approvalService };
export async function customerActor(req: AuthenticatedMedusaRequest) {
  if (req.auth_context?.actor_type !== "customer" || !req.auth_context.actor_id)
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Customer authentication required",
    );
  const core = req.scope.resolve<{
    extensions: {
      list(): readonly { id: string; placementApproval?: boolean }[];
    };
  }>("b2b_core");
  if (
    !core.extensions
      ?.list()
      .some((e) => e.id === "mantajs.approvals" && e.placementApproval === true)
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Register the Approvals checkout extension in Manta Core",
    );
  return resolveApprovalActor(
    req.scope,
    storeCompanyId(req),
    req.auth_context.actor_id,
  );
}
export async function requestCandidate(
  req: AuthenticatedMedusaRequest,
  cart_id: string,
): Promise<Placement> {
  const actor = await customerActor(req);
  const candidate = await nativeCartCandidate(req.scope, actor, cart_id);
  return {
    ...candidate,
    ...actor,
    snapshot_hash: approvalSnapshotHash(candidate.snapshot),
    idempotency_key: "approval-request:" + cart_id,
  };
}
export async function requestDraftCandidate(
  req: AuthenticatedMedusaRequest,
  draft_order_id: string,
): Promise<Placement> {
  const actor = await customerActor(req);
  const candidate = await nativeDraftCandidate(
    req.scope,
    actor,
    draft_order_id,
  );
  return {
    ...candidate,
    ...actor,
    snapshot_hash: approvalSnapshotHash(candidate.snapshot),
    idempotency_key: "approval-request:" + draft_order_id,
  };
}

/** Same native lock order as Core checkout; capture snapshot before pending becomes visible. */
export async function withApprovalCartLocks<T>(
  container: MedusaContainer,
  cart_id: string,
  work: () => Promise<T>,
): Promise<T> {
  const locking = container.resolve<ILockingModule>(Modules.LOCKING);
  return locking.execute(
    `b2b-checkout:${cart_id}`,
    () => locking.execute(cart_id, work, { timeout: 30, expire: 120 }),
    { timeout: 30, expire: 120 },
  );
}
