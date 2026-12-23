import { MedusaError } from "@medusajs/framework/utils";
import { randomUUID } from "node:crypto";
import type {
  ApprovalPort,
  Decision,
  Actor,
  Placement,
  Receipt,
  Approval,
  Budget,
  Policy,
  Reservation,
} from "./types";
export const periodOf = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
export function amount(value: string): bigint {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9][0-9]{0,27})(\.[0-9]{1,12})?$/.test(value)
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Invalid exact amount",
    );
  const [a, b = ""] = value.split(".");
  return BigInt(a) * 10n ** 12n + BigInt(b.padEnd(12, "0"));
}
export function decimal(value: bigint): string {
  const s = value < 0n ? -value : value;
  const whole = s / 10n ** 12n;
  const frac = (s % 10n ** 12n).toString().padStart(12, "0").replace(/0+$/, "");
  return `${value < 0n ? "-" : ""}${whole}${frac ? "." + frac : ""}`;
}
function scope(input: Placement, policy: Policy, budget: Budget) {
  if (
    !["admin", "member"].includes(input.role) ||
    !/^[a-z]{3}$/.test(input.currency_code) ||
    !input.snapshot_hash ||
    !input.idempotency_key ||
    !input.cart_id ||
    !input.customer_id
  )
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Invalid placement");
  if (input.currency_code !== budget.currency_code)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Budget currency mismatch",
    );
  for (const field of ["company_id", "buyer_id"] as const)
    if (input[field] !== policy[field] || input[field] !== budget[field])
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Company budget scope mismatch",
      );
  amount(input.amount);
  amount(policy.limit);
  amount(budget.committed);
  amount(budget.reserved);
}
// Eligibility is shared. Only the buyer holding a live reservation may finish it.
export function isCheckoutBuyer(approval: Approval, actor: Actor) {
  if (
    approval.company_id !== actor.company_id ||
    !approval.handled_by ||
    approval.status !== "approved"
  )
    return false;
  if (actor.role === "member")
    return (
      approval.buyer_id === actor.buyer_id &&
      approval.customer_id === actor.customer_id &&
      approval.handled_by !== actor.buyer_id
    );
  return (
    actor.role === "admin" &&
    actor.buyer_id !== approval.buyer_id &&
    actor.customer_id !== approval.customer_id
  );
}

async function assertExecutor(port: ApprovalPort, input: Placement) {
  if (!input.approval_id) {
    if (input.executor)
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Approval required for delegated placement",
      );
    return;
  }
  const actor = input.executor;
  const approval = await port.approval(input.approval_id);
  if (
    !actor ||
    !approval ||
    actor.company_id !== input.company_id ||
    !isCheckoutBuyer(approval, actor)
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Only the requester or a company admin can complete this approved purchase",
    );
}
function matches(
  input: Placement,
  approval: Approval,
  policy: Policy,
  budget: Budget,
) {
  return (
    approval.company_id === input.company_id &&
    approval.buyer_id === input.buyer_id &&
    approval.customer_id === input.customer_id &&
    approval.cart_id === input.cart_id &&
    approval.currency_code === input.currency_code &&
    amount(approval.amount) === amount(input.amount) &&
    approval.snapshot_hash === input.snapshot_hash &&
    approval.period === budget.period &&
    approval.policy_version === policy.version &&
    approval.type === "admin"
  );
}
function assertReceipt(
  reservation: Reservation | undefined,
  receipt: Receipt,
): asserts reservation is Reservation {
  if (
    !reservation ||
    reservation.budget_id !== receipt.budget_id ||
    reservation.generation !== receipt.generation
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Stale reservation receipt",
    );
}
export async function preparePlacement(
  port: ApprovalPort,
  input: Placement,
): Promise<Receipt | null> {
  if (input.verify_existing_hold)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Completed cart cannot start payment",
    );
  if (input.role === "admin" && !input.approval_id && !input.executor)
    return null;
  const policy = await port.policy(),
    budget = await port.budget();
  scope(input, policy, budget);
  await assertExecutor(port, input);
  const previous = await port.reservation(input.idempotency_key);
  if (
    previous &&
    ((previous.status !== "released" &&
      previous.executor_buyer_id !== input.executor?.buyer_id) ||
      previous.budget_id !== budget.id ||
      previous.snapshot_hash !== input.snapshot_hash ||
      amount(previous.amount) !== amount(input.amount) ||
      previous.approval_id !== (input.approval_id ?? null))
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Placement key conflict",
    );
  if (previous && previous.status !== "released")
    return {
      id: previous.id,
      generation: previous.generation,
      budget_id: budget.id,
    };
  const approval = await permitted(port, input, policy, budget, previous);
  const reservation: Reservation = {
    id: previous?.id ?? port.id(),
    budget_id: budget.id,
    idempotency_key: input.idempotency_key,
    generation: (previous?.generation ?? 0) + 1,
    amount: decimal(amount(input.amount)),
    snapshot_hash: input.snapshot_hash,
    approval_id: input.approval_id ?? null,
    ...(input.executor ? { executor_buyer_id: input.executor.buyer_id } : {}),
    status: "held",
    order_id: null,
  };
  await port.saveBudget({
    ...budget,
    reserved: decimal(amount(budget.reserved) + amount(reservation.amount)),
  });
  await port.saveReservation(reservation);
  if (approval)
    await port.saveApproval({ ...approval, reservation_id: reservation.id });
  return {
    id: reservation.id,
    generation: reservation.generation,
    budget_id: budget.id,
  };
}
async function permitted(
  port: ApprovalPort,
  input: Placement,
  policy: Policy,
  budget: Budget,
  previous?: Reservation,
): Promise<Approval | undefined> {
  const active = await port.cartApproval(input.cart_id);
  if (
    active &&
    (active.status === "pending" || active.id !== input.approval_id)
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Cart awaiting approval or explicit approved request",
    );
  if (input.approval_id) {
    const approval = await port.approval(input.approval_id);
    if (
      !approval ||
      approval.status !== "approved" ||
      !matches(input, approval, policy, budget) ||
      approval.consumed_order_id ||
      (approval.reservation_id && approval.reservation_id !== previous?.id)
    )
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Approval unavailable for this candidate",
      );
    return approval;
  }
  if (policy.mode === "unlimited") return;
  if (
    policy.currency_code === input.currency_code &&
    amount(policy.limit) > 0n
  ) {
    const purchase = amount(input.amount);
    if (policy.mode === "per_order" && purchase <= amount(policy.limit)) return;
    if (
      policy.mode === "monthly" &&
      amount(budget.committed) + amount(budget.reserved) + purchase <=
        amount(policy.limit)
    )
      return;
  }
  throw new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    "Company approval required",
  );
}
export async function canPlace(
  port: ApprovalPort,
  input: Placement,
): Promise<boolean> {
  if (input.role === "admin" && !input.approval_id && !input.executor)
    return true;
  try {
    const policy = await port.policy(),
      budget = await port.budget();
    scope(input, policy, budget);
    await assertExecutor(port, input);
    const previous =
      (await port.reservation(input.idempotency_key)) ??
      (await port.reservationForSnapshot(input.snapshot_hash));
    // Medusa can mark the cart complete before the provider authorizes.
    // Revalidate the existing hold only. Never authorize a new purchase here.
    if (input.verify_existing_hold && previous?.status !== "held") return false;
    if (previous && previous.status !== "released")
      return (
        previous.executor_buyer_id === input.executor?.buyer_id &&
        previous.budget_id === budget.id &&
        previous.snapshot_hash === input.snapshot_hash &&
        amount(previous.amount) === amount(input.amount) &&
        previous.approval_id === (input.approval_id ?? null)
      );
    await permitted(port, input, policy, budget, previous);
    return true;
  } catch {
    return false;
  }
}
export async function completePlacement(
  port: ApprovalPort,
  receipt: Receipt,
  order_id: string,
): Promise<void> {
  const reservation = await port.reservationById(receipt.id);
  assertReceipt(reservation, receipt);
  if (!order_id)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Order required");
  if (reservation.status === "committed") {
    if (reservation.order_id !== order_id)
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Reservation already consumed",
      );
    return;
  }
  if (reservation.status !== "held")
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Reservation released",
    );
  const budget = await port.budget();
  if (budget.id !== receipt.budget_id)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Budget scope mismatch",
    );
  if (amount(budget.reserved) < amount(reservation.amount))
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Inconsistent reservation accounting",
    );
  await port.saveBudget({
    ...budget,
    reserved: decimal(amount(budget.reserved) - amount(reservation.amount)),
    committed: decimal(amount(budget.committed) + amount(reservation.amount)),
  });
  await port.saveReservation({ ...reservation, status: "committed", order_id });
  if (reservation.approval_id) {
    const approval = await port.approval(reservation.approval_id);
    if (
      !approval ||
      approval.reservation_id !== reservation.id ||
      approval.consumed_order_id
    )
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Approval consumption conflict",
      );
    await port.saveApproval({ ...approval, consumed_order_id: order_id });
  }
}
export async function compensatePlacement(
  port: ApprovalPort,
  receipt: Receipt,
): Promise<void> {
  const reservation = await port.reservationById(receipt.id);
  // Obsolete compensation cannot affect a newer retry generation.
  if (!reservation || reservation.generation !== receipt.generation) return;
  assertReceipt(reservation, receipt);
  if (reservation.status === "released") return;
  const budget = await port.budget();
  if (budget.id !== receipt.budget_id)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Budget scope mismatch",
    );
  const field = reservation.status === "held" ? "reserved" : "committed";
  if (amount(budget[field]) < amount(reservation.amount))
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Inconsistent compensation accounting",
    );
  await port.saveBudget({
    ...budget,
    [field]: decimal(amount(budget[field]) - amount(reservation.amount)),
  });
  await port.saveReservation({
    ...reservation,
    status: "released",
    order_id: null,
  });
  if (reservation.approval_id) {
    const approval = await port.approval(reservation.approval_id);
    if (approval?.reservation_id === reservation.id)
      await port.saveApproval({
        ...approval,
        reservation_id: null,
        consumed_order_id: null,
      });
  }
}
export async function requestApproval(
  port: ApprovalPort,
  input: Placement,
): Promise<Approval> {
  const policy = await port.policy(),
    budget = await port.budget();
  scope(input, policy, budget);
  if (input.role !== "member")
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Company Admin buys without approval",
    );
  const existing = await port.cartApproval(input.cart_id);
  if (existing) {
    if (!matches(input, existing, policy, budget))
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "An approval already exists for a different purchase",
      );
    return existing;
  }
  const id = `appr_${randomUUID()}`;
  const approval: Approval = {
    id,
    company_id: input.company_id,
    buyer_id: input.buyer_id,
    customer_id: input.customer_id,
    cart_id: input.cart_id,
    currency_code: input.currency_code,
    amount: decimal(amount(input.amount)),
    snapshot: input.snapshot,
    snapshot_hash: input.snapshot_hash,
    period: budget.period,
    policy_version: policy.version,
    status: "pending",
    type: "admin",
    handled_by: null,
    handled_at: null,
    invalidated_by: null,
    invalidated_at: null,
    reservation_id: null,
    consumed_order_id: null,
  };
  await port.saveApproval(approval);
  await port.outbox({
    id: `${id}:pending`,
    event: "approval.pending",
    approval_id: id,
    company_id: input.company_id,
    buyer_id: input.buyer_id,
    status: "pending",
  });
  return approval;
}
export async function decideApproval(
  port: ApprovalPort,
  input: Decision,
): Promise<Approval> {
  const approval = await port.approval(input.id);
  if (
    !approval ||
    input.actor.role !== "admin" ||
    input.actor.company_id !== approval.company_id ||
    input.actor.buyer_id === approval.buyer_id ||
    input.actor.customer_id === approval.customer_id
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Distinct Company Admin required",
    );
  if (!["approved", "rejected"].includes(input.status))
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Invalid approval decision",
    );
  if (
    input.rejection_reason !== undefined &&
    (input.status !== "rejected" ||
      typeof input.rejection_reason !== "string" ||
      input.rejection_reason.length > 1000)
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Invalid rejection reason",
    );
  const reason = input.rejection_reason?.trim() || undefined;
  if (
    approval.rejection_reason === reason &&
    approval.status === input.status &&
    approval.handled_by === input.actor.buyer_id
  )
    return approval;
  if (approval.status !== "pending")
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Approval already decided",
    );
  const policy = await port.policy(),
    budget = await port.budget();
  if (
    approval.period !== budget.period ||
    approval.policy_version !== policy.version
  )
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Approval policy or period changed",
    );
  const updated = {
    ...approval,
    status: input.status,
    ...(reason ? { rejection_reason: reason } : {}),
    handled_by: input.actor.buyer_id,
    handled_at: new Date().toISOString(),
  };
  await port.saveApproval(updated);
  await port.outbox({
    id: `${approval.id}:${input.status}`,
    event: `approval.${input.status}`,
    approval_id: approval.id,
    company_id: approval.company_id,
    buyer_id: approval.buyer_id,
    status: "pending",
  });
  return updated;
}

// Keep driver errors and internal implementation details out of buyer responses.
export function approvalCommandError(error: unknown): MedusaError {
  if (error instanceof MedusaError) return error;
  return new MedusaError(
    MedusaError.Types.UNEXPECTED_STATE,
    "Unable to process the purchase approval",
  );
}
