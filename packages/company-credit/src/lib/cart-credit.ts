import { MathBN, MedusaError } from "@medusajs/framework/utils";
import { toNumber } from "./ledger";

/** `reference` written on native cart/order credit lines owned by this plugin. */
export const COMPANY_CREDIT_REFERENCE = "company_credit";

export type CreditLineLike = {
  id: string;
  amount: unknown;
  reference?: string | null;
  reference_id?: string | null;
  metadata?: Record<string, unknown> | null;
  deleted_at?: unknown;
};
export type CartLike = { total: unknown; subtotal: unknown; credit_lines?: CreditLineLike[] | null };

const notAllowed = (message: string): never => {
  throw new MedusaError(MedusaError.Types.NOT_ALLOWED, message);
};

export const ownCreditLines = <T extends CreditLineLike>(lines: T[] | null | undefined) =>
  (lines ?? []).filter((line) => line && !line.deleted_at && line.reference === COMPANY_CREDIT_REFERENCE);

const ownAmount = (cart: CartLike) =>
  ownCreditLines(cart.credit_lines).reduce((sum, line) => MathBN.add(sum, line.amount as any), MathBN.convert(0));

/**
 * Estimate only: nothing is held or debited until checkout. `payable` is what
 * remains due once foreign credit lines are kept and this plugin's own line is
 * set aside; only the available balance can cover it.
 */
export const quoteCartCredit = ({ available, cart }: { available: unknown; cart: CartLike }) => {
  const applied = ownAmount(cart);
  const payable = MathBN.max(MathBN.add(cart.total as any, applied), 0);
  const capacity = MathBN.max(available as any, 0);
  const applicable = MathBN.min(capacity, payable);
  return {
    available: toNumber(available as any),
    applicable: applicable.toNumber(),
    applied: applied.toNumber(),
    remaining_due: MathBN.sub(payable, applicable).toNumber(),
    merchandise_base: toNumber(cart.subtotal as any),
  };
};

export const planCreditSelection = ({
  available,
  cart,
  requested,
  checkout_registry,
}: {
  available: unknown;
  cart: CartLike;
  requested: number | undefined;
  checkout_registry: unknown;
}) => {
  assertCreditLifecycleRegistered(checkout_registry);
  const own = ownCreditLines(cart.credit_lines);
  const applied = ownAmount(cart);
  const payable = MathBN.add(cart.total as any, applied);
  const capacity = MathBN.convert(available as any);
  if (requested !== undefined) {
    if (MathBN.gt(requested, capacity)) notAllowed("Requested credit exceeds the available company credit");
    if (MathBN.gt(requested, payable)) notAllowed("Requested credit exceeds the amount due on this cart");
  }
  const amount = requested ?? MathBN.min(capacity, payable).toNumber();
  if (!(amount > 0)) notAllowed("No company credit can be applied to this cart");
  return {
    delete_line_ids: own.map((line) => line.id),
    amount,
  };
};

const RETIRED_SESSION = new Set(["canceled", "error"]);

/** Conservative: credit changes the amount due, so it is refused while a session is live. */
export const assertNoLivePaymentSession = (sessions: Array<{ status?: string | null }> | null | undefined) => {
  if ((sessions ?? []).some((session) => !RETIRED_SESSION.has(String(session?.status))))
    notAllowed("Cancel the cart payment session before changing company credit");
};

/** Refuse new selections when the host cannot actually settle this extension. */
export const assertCreditLifecycleRegistered = (registry: unknown): void => {
  const lifecycle = ["prepareCheckout", "completeCheckout", "compensateCheckout"] as const;
  const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
  const hasLifecycle = (value: unknown) => record(value) && lifecycle.every(key => typeof value[key] === "function");
  const registered = record(registry) && typeof registry.list === "function"
    ? (registry.list as () => unknown).call(registry) : null;
  const own = Array.isArray(registered) ? registered.find(value => record(value) && value.id === "mantajs.company-credit") : undefined;
  if (!hasLifecycle(registry) || !hasLifecycle(own))
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE,
      "Company credit checkout lifecycle is not registered. Configure companyCreditExtension on compatible Manta Core.");
};
