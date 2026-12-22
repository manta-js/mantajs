import { liveDraftAttempt } from "./draft-placement";
import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { paymentCapability } from "./payment-capability";
import { service } from "./context";
import { confirmationCommit } from "./commercial-write";
import { assertPropositionLease } from "./lease";

/** Proposition.status=confirmed for this order is the business commit of a confirmation.
 * Before it, compensation is complete; after it, nothing reconverts the order, cancels its
 * payment or schedule, or erases journal and outbox rows. */
type ConfirmationKey = { proposition_id: string; order_id: string };
type PaymentRef = { session: { id: string }; request?: { id: string } };
type AttemptInput = ConfirmationKey & {
  attempt?: string;
  payments?: PaymentRef[];
};

/** Reads the commit from the database. A read failure propagates: no compensation decides
 * blindly. */
export async function readConfirmation(
  scope: MedusaContainer,
  key: ConfirmationKey,
) {
  const [row] = await service(scope).listPropositions(
    { id: key.proposition_id },
    { take: 1 },
  );
  const commit = confirmationCommit(row, key.order_id);
  return commit ? { ...commit, proposition: row } : null;
}

/** A failure after this attempt's commit (lost response, engine persistence) returns the
 * committed proposition. Anything else keeps its original error. */
export async function recoverConfirmation<T>(
  scope: MedusaContainer,
  key: ConfirmationKey & { attempt: string },
  write: () => Promise<T>,
): Promise<T> {
  try {
    return await write();
  } catch (error) {
    const commit = await readConfirmation(scope, key).catch(() => null);
    if (commit && commit.attempt === key.attempt)
      return commit.proposition as T;
    throw error;
  }
}

/** Runs a compensation only while no confirmation is committed for this order. The read
 * and the compensation happen under the proposition's financial lease, so no commit can
 * land between them; without a live lease, nothing runs. */
export async function ifUncommitted(
  scope: MedusaContainer,
  key: ConfirmationKey,
  job: () => Promise<unknown>,
) {
  await assertPropositionLease(key.proposition_id);
  if (await readConfirmation(scope, key)) return;
  const attempt = await liveDraftAttempt(scope, key.order_id);
  if (attempt && (attempt.state === "committed" || attempt.payment_sessions?.length)) return;
  await job();
}

/** Payments an attempt may still revert: all of them before any commit, none of a committed
 * attempt, and for a failed concurrent attempt only those the commit did not engage. */
export function attemptPayments(
  input: { attempt?: string; payments?: PaymentRef[] },
  commit: {
    attempt: string | null;
    sessions: string[] | null;
    requests: string[] | null;
  } | null,
): PaymentRef[] {
  const payments = input.payments ?? [];
  if (!commit) return payments;
  if (commit.attempt && commit.attempt === input.attempt) return [];
  if (!commit.sessions) return [];
  const requests = commit.requests ?? [];
  return payments.filter(
    (p) =>
      !commit.sessions!.includes(p.session.id) &&
      (!p.request || !requests.includes(p.request.id)),
  );
}

/** Refunds or cancels this attempt's own payments and their initial requests. Unchanged
 * Payment Options calls; only the set of payments depends on the commit. */
export async function revertAttemptPayments(
  scope: MedusaContainer,
  input: AttemptInput,
) {
  await assertPropositionLease(input.proposition_id);
  const draftAttempt = await liveDraftAttempt(scope, input.order_id);
  if (draftAttempt && (draftAttempt.state === "committed" || draftAttempt.payment_sessions?.length)) return;
  const payments = attemptPayments(input, await readConfirmation(scope, input));
  if (!payments.length) return;
  const module = scope.resolve<any>(Modules.PAYMENT);
  for (const item of payments) {
    const session = await module.retrievePaymentSession(item.session.id, {
      relations: ["payment", "payment.captures", "payment.refunds"],
    });
    if (!session.payment) continue;
    const payment = session.payment;
    const captured = (payment.captures ?? []).reduce(
        (n: number, c: any) => n + Number(c.amount),
        0,
      ),
      refunded = (payment.refunds ?? []).reduce(
        (n: number, r: any) => n + Number(r.amount),
        0,
      );
    if (captured > refunded)
      await module.refundPayment({
        payment_id: payment.id,
        amount: captured - refunded,
      });
    else if (!captured) await module.cancelPayment(payment.id);
  }
  if (payments.some(p => p.request)) await paymentCapability(scope).cancelInitialPayment(
    scope,
    input.order_id,
    payments.flatMap(p => p.request ? [p.request.id] : []),
  );
}
