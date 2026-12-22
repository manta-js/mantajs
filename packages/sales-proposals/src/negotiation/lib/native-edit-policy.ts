import type { MedusaRequest } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { assertRevision, assertTransition } from "./policy";
export function nativeEditRevision(req: MedusaRequest): number {
  const value = req.headers?.["x-b2b-proposition-revision"];
  if (
    typeof value !== "string" ||
    !/^\d+$/.test(value) ||
    !Number.isSafeInteger(Number(value)) ||
    Number(value) < 1
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Provide the current x-b2b-proposition-revision header",
    );
  return Number(value);
}
export function assertNativeDraftIdentity(
  p: any,
  nativeId: string,
  binding: any,
) {
  if (
    !p ||
    p.draft_order_id !== nativeId ||
    !binding ||
    binding.company_id !== p.company_id
  )
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Company negotiation draft not found",
    );
}
export function nativeEditTransition(
  p: any,
  revision: number,
  actor: string,
  native?: { operation: string; method: string },
): any | null {
  if (p.revision !== revision)
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "This offer changed; reload before editing",
      "commercial_revision_conflict",
    );
  assertRevision(p, revision);
  assertTransition(p.status, "edit");
  // Native sessions stage reversible changes. Only direct writes and the commit
  // invalidate the published commercial revision; acceptance checks pending edits.
  const session = native?.operation.startsWith("draft-orders/edit") &&
    native.operation !== "draft-orders/edit/confirm";
  if (session || p.status === "draft") return null;
  return {
    status: "draft",
    revision: p.revision + 1,
    change_request: null,
    history: [
      ...(p.history ?? []),
      {
        action: "editing",
        revision: p.revision + 1,
        actor_id: actor,
        created_at: new Date().toISOString(),
      },
    ],
  };
}
