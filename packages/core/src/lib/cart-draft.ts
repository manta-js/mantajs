import { createHash } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { core, getCart, requireCompany } from "./context";
import {
  cartHasOrder,
  holdCompanyCart,
  assertCartPurchasable,
} from "./cart-hold";
import { createCompanyDraftOrderWorkflow } from "../workflows/company-draft";

export const cartDraftInputSchema = z
  .object({
    company_id: z.string().min(1).max(120),
    cart_id: z.string().min(1).max(120),
    actor_id: z.string().min(1).max(120),
    idempotency_key: z.string().min(1).max(120),
    mode: z.enum(["copy", "transfer"]),
    customer_id: z.string().min(1).max(120).optional(),
  })
  .strict();
const draftSnapshotSchema = z
  .object({
    region_id: z.string().min(1),
    sales_channel_id: z.string().min(1),
    customer_id: z.string().nullable().optional(),
    email: z.string().nullable().optional(),
    items: z
      .array(
        z.object({
          variant_id: z.string().min(1),
          quantity: z.number().int().positive(),
          unit_price: z.number().finite().nonnegative(),
        }),
      )
      .min(1),
  })
  .passthrough();
export type PrepareCompanyCartDraftInput = z.infer<typeof cartDraftInputSchema>;
export type CartDraftPreparationDTO = {
  readonly id: string;
  readonly company_id: string;
  readonly cart_id: string;
  readonly actor_id: string;
  readonly draft_order_id: string;
  readonly request_hash: string;
  readonly mode: "copy" | "transfer";
  readonly state: "prepared" | "creating" | "ready" | "needs_recovery";
  readonly snapshot: Readonly<Record<string, unknown>>;
  readonly created_at?: Date | string;
  readonly updated_at?: Date | string;
  readonly deleted_at?: Date | string | null;
};
export type PrepareCompanyCartDraftResult = {
  readonly preparation: CartDraftPreparationDTO;
  readonly draft_order_id: string;
};

const error = (message: string): never => {
  throw new MedusaError(MedusaError.Types.CONFLICT, message);
};
export function cartDraftIdentity(input: PrepareCompanyCartDraftInput) {
  const hash = createHash("sha256")
    .update(
      JSON.stringify([
        input.company_id,
        input.cart_id,
        input.actor_id,
        input.idempotency_key,
      ]),
    )
    .digest("hex");
  return {
    id: `bcdp_${hash.slice(0, 32)}`,
    draft_order_id: `order_bcdp_${hash.slice(0, 32)}`,
    request_hash: createHash("sha256")
      .update(
        JSON.stringify(
          input.customer_id === undefined
            ? [input.mode]
            : [input.mode, input.customer_id],
        ),
      )
      .digest("hex"),
  };
}
type PreparedDraftProjection = {
  id: string;
  metadata?: Record<string, unknown> | null;
  promotions?: { id: string }[] | null;
  items?: { adjustments?: { promotion_id?: string | null }[] | null }[] | null;
  shipping_methods?: {
    adjustments?: { promotion_id?: string | null }[] | null;
  }[] | null;
};

/** Verify initial provenance against the persisted snapshot, independent of later
 * native edits or conversion. Promotion relations are checked only at
 * creation; later edits or promotion deletion must not invalidate an idempotent result. */
async function preparedDraftIsComplete(
  scope: MedusaContainer,
  input: PrepareCompanyCartDraftInput,
  identity: ReturnType<typeof cartDraftIdentity>,
  snapshot: Readonly<Record<string, unknown>>,
  verifyAppliedPromotions = false,
): Promise<boolean> {
  const customerId = snapshot.customer_id;
  if (customerId !== null && typeof customerId !== "string") return false;
  const svc = core(scope);
  const [context] = await svc.listOrderContexts(
    { order_id: identity.draft_order_id, company_id: input.company_id },
    { take: 1 },
  );
  if (
    !context ||
    context.order_id !== identity.draft_order_id ||
    context.company_id !== input.company_id ||
    context.origin !== "admin" ||
    context.customer_id !== customerId
  )
    return false;
  const { data } = await scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order",
      filters: { id: identity.draft_order_id },
      fields: [
        "id",
        "metadata",
        ...(verifyAppliedPromotions ? [
          "items.adjustments.promotion_id",
          "shipping_methods.adjustments.promotion_id",
          "promotions.id",
        ] : []),
      ],
    });
  const draft = data[0] as PreparedDraftProjection | undefined;
  const placementId = draft?.metadata?.b2b_placement;
  if (
    !draft ||
    draft.id !== identity.draft_order_id ||
    draft.metadata?.b2b_core_cart_draft !== identity.id ||
    typeof placementId !== "string" ||
    !placementId
  )
    return false;
  const [placement] = await svc.listOrderPlacements(
    { id: placementId, order_id: draft.id, company_id: input.company_id },
    { take: 1 },
  );
  if (
    !placement ||
    placement.id !== placementId ||
    placement.order_id !== draft.id ||
    placement.company_id !== input.company_id ||
    placement.origin !== "admin" ||
    placement.customer_id !== customerId
  )
    return false;
  const originalActor = context.placed_by_actor_type === "user" &&
    context.placed_by_actor_id === input.actor_id;
  if (!originalActor) {
    // Commercial confirmation legitimately replaces the placing actor, but not
    // the original customer/context/placement. Accept only the committed server
    // confirmation linked by this exact context, never a converted order alone.
    if (verifyAppliedPromotions || context.placed_by_actor_type !== "customer" ||
      typeof context.placed_by_actor_id !== "string") return false;
    const propositionId = context.snapshot?.proposition_id;
    const revision = context.snapshot?.revision;
    if (typeof propositionId !== "string" || !propositionId ||
      typeof revision !== "number" || !Number.isInteger(revision) || revision < 1) return false;
    let negotiation: any;
    try { negotiation = scope.resolve("b2b_proposition_management"); }
    catch { return false; }
    if (typeof negotiation?.listPropositions !== "function") return false;
    const [proposition] = await negotiation.listPropositions({
      id: propositionId,
      company_id: input.company_id,
      draft_order_id: identity.draft_order_id,
    }, { take: 1 });
    // Confirmation writes the context just before its commercial commit. A
    // concurrent reader must fail closed without demoting an already ready
    // journal while that linked proposition is still awaiting its commit.
    if (proposition?.id === propositionId &&
      proposition.company_id === input.company_id &&
      proposition.draft_order_id === identity.draft_order_id &&
      proposition.revision === revision && proposition.status === "published" &&
      !proposition.confirmed_by && !proposition.confirmed_at &&
      (proposition.order_id == null || proposition.order_id === identity.draft_order_id))
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "The linked commercial confirmation is not committed; retry after it completes",
        "cart_draft_confirmation_in_progress",
      );
    if (!proposition || proposition.id !== propositionId ||
      proposition.company_id !== input.company_id ||
      proposition.draft_order_id !== identity.draft_order_id ||
      proposition.order_id !== identity.draft_order_id ||
      !["confirmed", "cancelled"].includes(proposition.status) ||
      proposition.confirmed_by !== context.placed_by_actor_id ||
      !proposition.confirmed_at ||
      proposition.revision !== revision ||
      !Array.isArray(proposition.history) ||
      !proposition.history.some((entry: any) => entry.action === "confirmed" &&
        entry.actor_id === context.placed_by_actor_id && entry.revision === revision))
      return false;
  }
  if (!verifyAppliedPromotions) return true;
  const linkedPromotions = new Set(draft.promotions?.map(({ id }) => id));
  return [...(draft.items ?? []), ...(draft.shipping_methods ?? [])].every(
    (line) =>
      (line.adjustments ?? []).every(
        ({ promotion_id }) => !promotion_id || linkedPromotions.has(promotion_id),
      ),
  );
}

/** Privileged merchant/system primitive. HTTP adapters must authenticate the merchant.
 * Lock order matches checkout. A transfer is terminal; failures after creation starts
 * retain the hold and journal for explicit operator reconciliation. */
export async function prepareCompanyCartDraft(
  scope: MedusaContainer,
  input: PrepareCompanyCartDraftInput,
): Promise<PrepareCompanyCartDraftResult> {
  const parsed = cartDraftInputSchema.safeParse(input);
  if (!parsed.success)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, parsed.error.message);
  input = Object.freeze(parsed.data);
  const identity = cartDraftIdentity(input);
  const svc = core(scope),
    locking = scope.resolve<any>(Modules.LOCKING);
  let entered = false;
  try {
    return await locking.execute(
      `b2b-checkout:${input.cart_id}`,
      () =>
        locking.execute(
          input.cart_id,
          async () => {
            entered = true;
            const leaseDb = scope.resolve<any>(
              ContainerRegistrationKeys.PG_CONNECTION,
            );
            return leaseDb.transaction(async (trx: any) => {
              const acquired = await trx.raw(
                "select pg_try_advisory_xact_lock(hashtextextended(?, 0)) as acquired",
                [`b2b-core-cart-draft:${input.cart_id}`],
              );
              if (!acquired.rows?.[0]?.acquired)
                error(
                  "A cart draft preparation is already running; retry later",
                );
              const company = await svc.retrieveCompany(input.company_id);
              const [binding] = await svc.listCartContexts({
                cart_id: input.cart_id,
                company_id: input.company_id,
              });
              if (!binding || company.status !== "active")
                throw new MedusaError(
                  MedusaError.Types.NOT_FOUND,
                  "Company cart not found",
                );
              let [operation] = await svc.listCartDraftPreparations(
                { id: identity.id },
                { take: 1 },
              );
              const replay = Boolean(operation);
              if (operation && operation.request_hash !== identity.request_hash)
                error(
                  "Idempotency key already used with another mode or buyer",
                );
              const cart = await getCart(scope, input.cart_id);
              if (!cart)
                throw new MedusaError(
                  MedusaError.Types.NOT_FOUND,
                  "Company source cart not found",
                );
              if (cart.currency_code !== company.currency_code)
                error("Company currency and source cart differ");
              if (
                cart.metadata?.b2b_context?.company_id &&
                cart.metadata.b2b_context.company_id !== input.company_id
              )
                error("Cart attribution is inconsistent");
              if (!operation) {
                if (await cartHasOrder(scope, cart))
                  error("Completed carts cannot become drafts");
                await assertCartPurchasable(scope, cart.id);
                if (
                  !cart.region_id ||
                  !cart.sales_channel_id ||
                  !cart.items?.length
                )
                  error("Cart needs region, sales channel and items");
                if (
                  (cart.payment_collection?.payment_sessions ?? []).some(
                    (s: any) =>
                      [
                        "authorized",
                        "captured",
                        "pending",
                        "pending_authorization",
                        "requires_more",
                      ].includes(s.status),
                  )
                )
                  error(
                    "Resolve active cart payment sessions before preparing a draft",
                  );
                // The cart creator is provenance, not necessarily a current Buyer.
                // An explicit merchant choice is authorized against this Company.
                let customerId: string | null = binding.customer_id ?? null;
                let email = cart.email;
                if (input.customer_id) {
                  await requireCompany(
                    scope,
                    input.company_id,
                    input.customer_id,
                  );
                  customerId = input.customer_id;
                  const customer = await scope
                    .resolve(Modules.CUSTOMER)
                    .retrieveCustomer(customerId);
                  email = customer.email ?? null;
                } else if (customerId) {
                  const buyers = await svc.listBuyers({
                    company_id: input.company_id,
                    customer_id: customerId,
                    active: true,
                  });
                  if (
                    !buyers.some(
                      (b) =>
                        b.company_id === input.company_id &&
                        b.customer_id === customerId &&
                        b.active,
                    )
                  )
                    customerId = null;
                }
                const items = cart.items.map((item: any) => {
                  if (
                    !item.variant_id ||
                    !Number.isInteger(Number(item.quantity)) ||
                    Number(item.quantity) < 1
                  )
                    error(
                      "Cart lines must contain purchasable variants and positive integer quantities",
                    );
                  if (
                    !Number.isFinite(Number(item.unit_price)) ||
                    Number(item.unit_price) < 0
                  )
                    error("Cart line price is invalid");
                  return {
                    variant_id: item.variant_id,
                    quantity: Number(item.quantity),
                    unit_price: Number(item.unit_price),
                  };
                });
                operation = await svc.createCartDraftPreparations({
                  ...identity,
                  company_id: input.company_id,
                  cart_id: input.cart_id,
                  actor_id: input.actor_id,
                  mode: input.mode,
                  state: "prepared",
                  snapshot: {
                    region_id: cart.region_id,
                    sales_channel_id: cart.sales_channel_id,
                    customer_id: customerId,
                    email,
                    shipping_address: cart.shipping_address,
                    billing_address: cart.billing_address,
                    items,
                  },
                });
              }
              const db = scope.resolve<any>(
                ContainerRegistrationKeys.PG_CONNECTION,
              );
              const found = await db.raw(
                'select id, deleted_at, metadata from "order" where id = ?',
                [identity.draft_order_id],
              );
              if (found.rows?.[0]?.deleted_at)
                error(
                  "The reserved draft was deleted; manual recovery is required",
                );
              if (
                found.rows?.[0] &&
                found.rows[0].metadata?.b2b_core_cart_draft !== identity.id
              )
                error("Reserved draft identity belongs to another operation");
              if (operation.state === "ready" && !found.rows?.[0])
                error("Prepared draft is missing; manual recovery is required");
              const needsRecovery = async (): Promise<never> => {
                await svc.updateCartDraftPreparations({
                  id: identity.id,
                  state: "needs_recovery",
                });
                throw new MedusaError(
                  MedusaError.Types.CONFLICT,
                  "Draft preparation requires operator reconciliation; the existing order is not proof of completed creation",
                  "cart_draft_needs_recovery",
                );
              };
              if (operation.state === "ready") {
                if (operation.snapshot?._core_draft_completion_version !== 1)
                  return needsRecovery();
                if (!(await preparedDraftIsComplete(scope, input, identity, operation.snapshot)))
                  return needsRecovery();
                if (input.mode === "transfer") {
                  const purchase = await svc.getPurchaseState(input.cart_id);
                  if (
                    purchase.state !== "transferred" ||
                    purchase.company_id !== input.company_id ||
                    purchase.holder_module !== "b2b_core" ||
                    purchase.holder_ref !== identity.id
                  )
                    return needsRecovery();
                }
                return {
                  preparation: operation,
                  draft_order_id: identity.draft_order_id,
                };
              }
              // Native creation can commit before attribution and promotion links.
              // This adapter has no qualified continuation of that workflow here:
              // preserve the journal/hold for reconciliation, never infer success.
              if (found.rows?.[0]) return needsRecovery();
              if (replay && !found.rows?.[0]) {
                if (await cartHasOrder(scope, cart))
                  error(
                    "The source cart was completed; reconcile this preparation",
                  );
                if (
                  (cart.payment_collection?.payment_sessions ?? []).some(
                    (session: any) =>
                      [
                        "authorized",
                        "captured",
                        "pending",
                        "pending_authorization",
                        "requires_more",
                      ].includes(session.status),
                  )
                )
                  error(
                    "Resolve active cart payment sessions before resuming this preparation",
                  );
              }
              const hold = {
                cart_id: input.cart_id,
                holder_module: "b2b_core",
                holder_ref: identity.id,
              };
              if (input.mode === "transfer")
                await holdCompanyCart(scope, {
                  ...hold,
                  company_id: input.company_id,
                  actor: { type: "user", id: input.actor_id },
                });
              else await assertCartPurchasable(scope, cart.id);
              if (!found.rows?.[0]) {
                // Once creation starts no failure automatically reopens a transferred cart.
                await svc.updateCartDraftPreparations({
                  id: identity.id,
                  state: "creating",
                });
                try {
                  const snapshot = draftSnapshotSchema.parse(
                    operation.snapshot,
                  );
                  await createCompanyDraftOrderWorkflow(scope).run({
                    input: {
                      ...snapshot,
                      customer_id: snapshot.customer_id ?? undefined,
                      email: snapshot.email ?? undefined,
                      company_id: input.company_id,
                      actor_id: input.actor_id,
                      source_cart_id: input.cart_id,
                      draft_order_id: identity.draft_order_id,
                      cart_preparation_id: identity.id,
                    },
                    context: { transactionId: identity.id },
                  });
                } catch (cause) {
                  await svc.updateCartDraftPreparations({
                    id: identity.id,
                    state: "needs_recovery",
                  });
                  throw cause;
                }
              }
              if (!(await preparedDraftIsComplete(scope, input, identity, operation.snapshot, true)))
                return needsRecovery();
              if (input.mode === "transfer") await svc.commitHold(hold);
              operation = await svc.updateCartDraftPreparations({
                id: identity.id,
                state: "ready",
                snapshot: { ...operation.snapshot, _core_draft_completion_version: 1 },
              });
              return {
                preparation: operation,
                draft_order_id: identity.draft_order_id,
              };
            });
          },
          { timeout: 30, expire: 120 },
        ),
      { timeout: 30, expire: 120 },
    );
  } catch (cause) {
    if (entered) throw cause;
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "This cart is busy; retry in a moment",
      "cart_checkout_in_progress",
    );
  }
}
