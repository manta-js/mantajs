import { service } from "./context";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { assertPropositionLease } from "./lease";

const recovery = () =>
  new MedusaError(
    MedusaError.Types.CONFLICT,
    "This draft may have an interrupted confirmation. Review the native order and payments before changing the commercial offer",
    "commercial_draft_recovery_required",
  );
const fields = [
  "id",
  "metadata",
  "is_draft_order",
  "payment_collections.id",
  "payment_collections.status",
  "payment_collections.authorized_amount",
  "payment_collections.captured_amount",
  "payment_collections.refunded_amount",
  "payment_collections.payment_sessions.id",
  "payment_collections.payment_sessions.status",
  "payment_collections.payments.id",
  "payment_collections.payments.canceled_at",
  "payment_collections.payments.captured_at",
  "payment_collections.payments.captures.amount",
  "payment_collections.payments.refunds.amount",
];
function rows(value: unknown): any[] {
  if (!Array.isArray(value)) throw recovery();
  return value;
}
function amount(value: any): number {
  const number = Number(value?.numeric ?? value ?? 0);
  if (!Number.isFinite(number) || number < 0) throw recovery();
  return number;
}
function assertNoNativeCommitment(collection: any) {
  // Empty/unpaid collections are not attempts. Canceled attempts may retain their
  // historical authorization amount after native cancellation has cleared them.
  if (
    collection.status &&
    !["not_paid", "canceled"].includes(collection.status)
  )
    throw recovery();
  const authorized = amount(collection.authorized_amount);
  if (authorized > 0 && collection.status !== "canceled") throw recovery();
  if (
    amount(collection.captured_amount) > 0 ||
    amount(collection.refunded_amount) > 0
  )
    throw recovery();
  for (const session of rows(collection.payment_sessions))
    if (session?.status !== "canceled") throw recovery();
  for (const payment of rows(collection.payments)) {
    if (!payment?.canceled_at || payment.captured_at) throw recovery();
    // Do not infer settlement from a net-zero arithmetic comparison. Retained
    // captures/refunds still require review through native financial recovery.
    for (const movement of [
      ...rows(payment.captures),
      ...rows(payment.refunds),
    ])
      if (amount(movement?.amount) > 0) throw recovery();
  }
}
function registered(scope: MedusaContainer, key: string): any | null {
  if (
    typeof scope.hasRegistration === "function" &&
    !scope.hasRegistration(key)
  )
    return null;
  const module = scope.resolve<any>(key, { allowUnregistered: true });
  if (
    !module &&
    typeof scope.hasRegistration === "function" &&
    scope.hasRegistration(key)
  )
    throw recovery();
  return module ?? null;
}

/** A lease serializes live calls, but a killed confirmation can leave native
 * financial effects committed before proposition.status=confirmed. This guard
 * reads those authoritative boundaries before commercial terms or decisions change.
 * Call after Company/revision/transition checks, after any no-op terminal replay.
 */
export async function assertCommercialDraftMutable(
  scope: MedusaContainer,
  p: any,
) {
  try {
    await assertPropositionLease(p.id);
    const [attempt] = await service(scope).listPropositionPlacementAttempts({ draft_order_id: p.draft_order_id, state: { $ne: "canceled" } }, { take: 1 });
    if (attempt) throw recovery();
    const approvals = registered(scope, "approval");
    if (approvals?.assertResourceMutable) await approvals.assertResourceMutable({ type: "draft_order", id: p.draft_order_id });
    const { data } = await scope
      .resolve<any>(ContainerRegistrationKeys.QUERY)
      .graph(
        {
          entity: "order",
          fields,
          filters: { id: p.draft_order_id },
        },
        { throwIfKeyNotFound: true },
      );
    const native = data?.[0];
    if (
      native?.metadata?.b2b_merchant_proposal_placement ||
      !native ||
      native.id !== p.draft_order_id ||
      native.is_draft_order !== true
    )
      throw recovery();
    // The explicit requested relationship must be readable, not silently absent.
    if (!Array.isArray(native.payment_collections)) throw recovery();
    for (const collection of native.payment_collections)
      assertNoNativeCommitment(collection);
    const companyPayments = registered(scope, "b2b_company_payment_options");
    if (companyPayments) {
      const [schedules, requests] = await Promise.all([
        companyPayments.listOrderPaymentSchedules(
          { order_id: p.draft_order_id, status: { $ne: "canceled" } },
          { take: 1, select: ["id", "status"] },
        ),
        companyPayments.listPaymentRequests(
          { order_id: p.draft_order_id, status: { $ne: "canceled" } },
          { take: 1, select: ["id", "status"] },
        ),
      ]);
      // SQL existence queries select unresolved states before applying take.
      // Any returned row blocks, even if an adapter ignored the status filter.
      if (
        !Array.isArray(schedules) ||
        !Array.isArray(requests) ||
        schedules.length ||
        requests.length
      )
        throw recovery();
    }
    const bank = registered(scope, "bank_transfer");
    if (bank) {
      const submissions = await bank.listBankTransferSubmissions(
        { order_id: p.draft_order_id },
        { take: 1, select: ["id"] },
      );
      if (!Array.isArray(submissions) || submissions.length) throw recovery();
    }
    // No OrderChange read: pending commercial editing alone is cancellable.
    await assertPropositionLease(p.id);
  } catch {
    // A configured module failing to load/read is never interpreted as absent.
    throw recovery();
  }
}
