import { deliveryCapabilities } from "./delivery";
import type { MedusaContainer } from "@medusajs/framework/types";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import {
  cartHasOrder,
  getCartPurchaseState,
  holdCompanyCart,
} from "@mantajs/core/lib/cart-hold";
import { getCart, requireCart, requireCompany } from "@mantajs/core/lib/context";
import { b2b, order, project, service } from "./context";
import { createDraft, validateCommercial } from "./commerce";
import { publicSnapshot } from "./policy";
import { assertQuoteInitiation, quoteExpired } from "./quote-policy";
import { getQuoteSettings } from "./quote-settings";
import {
  ACTIVE_STATES,
  HOLDER_MODULE,
  assertTransferComplete,
  blockerError,
  cartFingerprint,
  storeTransferStatus,
  toStoreTransfer,
  transferBlockers,
  type TransferActor,
} from "./cart-transfer-policy";
import {
  driveTransfer,
  startTransfer,
  type TransferOutcome,
  type TransferPorts,
  type TransferRow,
} from "./cart-transfer-saga";

/** Medusa adapter of the Cart transfer saga, plus its HTTP handlers. The native points
 * used here (preserved draft ID, transfer marker, locks, lease, hold, final marker and
 * outbox row) are exercised by tests/integration/cart-transfer.ts. */

const LIVE_STATES = [
  ...ACTIVE_STATES,
  "committed",
  "needs_recovery",
  "conflict_detected",
];
const OPEN_PROPOSITION = [
  "requested",
  "draft",
  "published",
  "changes_requested",
];

function notFound(what = "Cart"): never {
  throw new MedusaError(MedusaError.Types.NOT_FOUND, `${what} not found`);
}
function forbidden(message = "Company access is not available"): never {
  throw new MedusaError(MedusaError.Types.FORBIDDEN, message);
}
const hidden = (error: any) =>
  error?.type === MedusaError.Types.FORBIDDEN ||
  error?.type === MedusaError.Types.NOT_FOUND;

/** Same lock order as Core checkout: `b2b-checkout:{cart}`, then the raw `cart_id`
 * shared with native mutators and holds. A busy Cart is a 409, never a silent wait. */
export async function withCartLocks<T>(
  scope: MedusaContainer,
  cartId: string,
  job: () => Promise<T>,
): Promise<T> {
  const locking = scope.resolve<any>(Modules.LOCKING);
  let entered = false;
  try {
    return await locking.execute(
      `b2b-checkout:${cartId}`,
      () =>
        locking.execute(
          cartId,
          () => {
            entered = true;
            return job();
          },
          { timeout: 30, expire: 120 },
        ),
      { timeout: 30, expire: 120 },
    );
  } catch (error) {
    if (entered) throw error;
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "This cart is busy; retry in a moment",
      "cart_checkout_in_progress",
    );
  }
}

/** Recovery lease: a PostgreSQL transaction-scoped advisory lock, released by commit,
 * rollback or a dropped connection. No TTL is assumed; the connection stays checked out
 * for the whole drive. Fencing (operation_version) still guards every write. */
async function withLease<T>(
  scope: MedusaContainer,
  id: string,
  job: () => Promise<T>,
): Promise<{ acquired: false } | { acquired: true; value: T }> {
  const db = scope.resolve<any>(ContainerRegistrationKeys.PG_CONNECTION);
  return db.transaction(async (trx: any) => {
    const result = await trx.raw(
      "select pg_try_advisory_xact_lock(hashtextextended(?, 0)) as acquired",
      [`b2b-cart-transfer-lease:${id}`],
    );
    if (!result.rows?.[0]?.acquired) return { acquired: false as const };
    return { acquired: true as const, value: await job() };
  });
}

async function assertActor(
  scope: MedusaContainer,
  actor: TransferActor,
  companyId: string,
) {
  if (actor.type === "customer") {
    await requireCompany(scope, companyId, actor.id);
    return;
  }
  const company = await b2b(scope)
    .retrieveCompany(companyId)
    .catch(() => null);
  if (!company) notFound("Company");
  if (company.status !== "active") forbidden();
}

/** The server Cart of this Company. A Cart of another Company, or one without a
 * CartContext, is a 404: its existence is not disclosed. */
async function loadCompanyCart(
  scope: MedusaContainer,
  actor: TransferActor,
  companyId: string,
  cartId: string,
) {
  await assertActor(scope, actor, companyId);
  if (actor.type === "customer") {
    try {
      return await requireCart(scope, companyId, cartId, actor.id);
    } catch (error) {
      if (hidden(error)) notFound();
      throw error;
    }
  }
  const [binding] = await b2b(scope).listCartContexts({ cart_id: cartId });
  if (!binding || binding.company_id !== companyId) notFound();
  const cart = await getCart(scope, cartId).catch(() => null);
  if (!cart) notFound();
  const owner = cart.metadata?.b2b_context?.company_id;
  if (owner && owner !== companyId) notFound();
  const company = await b2b(scope).retrieveCompany(companyId);
  if (cart.currency_code !== company.currency_code)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Company currency and cart differ",
    );
  return cart;
}

/** The addressee is an existing native customer and an active Buyer of this active
 * Company. Not the actor, and not necessarily the Cart creator. */
async function assertParties(
  scope: MedusaContainer,
  t: { company_id: string; customer_id: string },
) {
  await requireCompany(scope, t.company_id, t.customer_id);
}

async function legacyActive(
  scope: MedusaContainer,
  companyId: string,
  cartId: string,
) {
  const entries = await service(scope).listPropositions({
    company_id: companyId,
    source_cart_id: cartId,
    status: OPEN_PROPOSITION,
  });
  return entries.some((p: any) => !p.transfer_id && !quoteExpired(p));
}

async function findLive(scope: MedusaContainer, cartId: string) {
  const [live] = await service(scope).listCartTransfers(
    { source_cart_id: cartId, state: LIVE_STATES },
    { take: 1 },
  );
  return (live as unknown as TransferRow) ?? null;
}

const holdRef = (t: TransferRow) => ({
  cart_id: t.source_cart_id,
  holder_module: HOLDER_MODULE,
  holder_ref: t.id,
});

/** Native draft input from the persisted snapshot only; prices are recalculated. The
 * address IDs are re-validated against the Company; the copied fields come from the
 * snapshot (see drafts.create). */
function draftInput(t: TransferRow) {
  const s = t.snapshot as Record<string, any>;
  return {
    customer_id: t.customer_id,
    origin: t.actor_type === "customer" ? "store" : "admin",
    email: s.email ?? undefined,
    shipping_phone: s.shipping_phone ?? undefined,
    region_id: s.region_id,
    sales_channel_id: s.sales_channel_id,
    shipping_address_id: s.shipping_address_id,
    billing_address_id: s.billing_address_id ?? undefined,
    items: s.items,
    shipping_option_id: s.shipping_option_id ?? undefined,
    promo_codes: s.promo_codes ?? [],
  };
}

export function medusaTransferPorts(scope: MedusaContainer): TransferPorts {
  const svc = service(scope);
  const row = (value: any) => value as TransferRow;
  return {
    store: {
      async findByKey(key) {
        const [found] = await svc.listCartTransfers(key, { take: 1 });
        return found ? row(found) : null;
      },
      findLive: (cartId) => findLive(scope, cartId),
      retrieve: async (id) => row(await svc.retrieveCartTransfer(id)),
      claim: async (input) => {
        const claimed = await svc.claimCartTransfer(input as any);
        return { transfer: row(claimed.transfer), created: claimed.created };
      },
      takeOver: async (id) => row(await svc.takeOverCartTransfer(id)),
      advance: async (input) => row(await svc.advanceCartTransfer(input)),
      commit: async (input) => {
        const done = await svc.commitCartTransfer(input);
        return { transfer: row(done.transfer), proposition: done.proposition };
      },
      finalize: async (input) => row(await svc.finalizeCartTransfer(input)),
      settleFailed: async (input) =>
        row(await svc.settleFailedCartTransfer(input)),
      takePending: async (input) =>
        (await svc.takePendingCartTransfers(input)).map(row),
      legacyActive: (companyId, cartId) =>
        legacyActive(scope, companyId, cartId),
    },
    withCartLocks: (cartId, job) => withCartLocks(scope, cartId, job),
    withLease: (id, job) => withLease(scope, id, job),
    access: {
      assertActor: (actor, companyId) => assertActor(scope, actor, companyId),
      loadCart: (actor, companyId, cartId) =>
        loadCompanyCart(scope, actor, companyId, cartId),
      assertParties: (t) => assertParties(scope, t),
      addresses: (companyId) =>
        b2b(scope).listCompanyAddresses({ company_id: companyId }),
    },
    cart: {
      load: (cartId) => getCart(scope, cartId),
      hasOrder: (cart) => cartHasOrder(scope, cart),
      purchaseState: (cartId) => getCartPurchaseState(scope, cartId),
    },
    holds: {
      async hold(t) {
        await holdCompanyCart(scope, {
          ...holdRef(t),
          company_id: t.company_id,
          actor: { type: t.actor_type, id: t.actor_id },
        });
      },
      async commit(t) {
        await b2b(scope).commitHold(holdRef(t));
      },
      async release(t) {
        await b2b(scope).releaseHold(holdRef(t));
      },
    },
    drafts: {
      async validate(t) {
        await validateCommercial(scope, t.company_id, draftInput(t));
      },
      async find(draftId, transferId) {
        // Raw read: soft-deleted rows count, so an ID is never recreated.
        const db = scope.resolve<any>(ContainerRegistrationKeys.PG_CONNECTION);
        const result = await db.raw(
          `select id, deleted_at from "order"
            where id = ? or metadata->>'b2b_transfer_id' = ?
            order by (id = ?) desc limit 1`,
          [draftId, transferId, draftId],
        );
        const found = result.rows?.[0];
        return found ? { id: found.id, deleted: !!found.deleted_at } : null;
      },
      async create(t, draftId) {
        const s = t.snapshot as Record<string, any>;
        const draft = await createDraft(
          scope,
          t.company_id,
          draftInput(t),
          t.actor_id,
          {
            id: draftId,
            transferId: t.id,
            cleanup: false,
            addresses: {
              shipping: s.shipping_address,
              billing: s.billing_address,
            },
          },
        );
        return { id: draft.id };
      },
      snapshot: async (draftId) => publicSnapshot(await order(scope, draftId)),
    },
    now: () => new Date(),
  };
}

/** Legacy RFQ copies stay available but never coexist with a transfer: a held or
 * transferred Cart, or one with a live transfer claim, is refused. Call under the Cart
 * locks. A copy does not hold the Cart; checkout stays possible afterwards. */
export async function assertCartOpenForCopy(
  scope: MedusaContainer,
  cartId: string,
) {
  const purchase = await getCartPurchaseState(scope, cartId);
  if (purchase.state === "held") blockerError("cart_held");
  if (purchase.state === "transferred")
    blockerError("cart_already_transferred");
  if (await findLive(scope, cartId)) blockerError("cart_transfer_active");
}

/** Publish and confirm refuse a transferred proposition until its Cart hold is committed. */
export async function assertPropositionTransferComplete(
  scope: MedusaContainer,
  p: { transfer_id?: string | null },
) {
  if (!p.transfer_id) return;
  const [transfer] = await service(scope).listCartTransfers(
    { id: p.transfer_id },
    { take: 1 },
  );
  assertTransferComplete(p, transfer as any);
}

// ---- HTTP -------------------------------------------------------------------

const id = z.string().min(1).max(120);
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
const message = z.string().trim().min(1).max(4000);
// Strict: a Buyer cannot name another addressee; only the merchant body has customer_id.
export const storeBody = z
  .object({
    cart_id: id,
    intent: z.enum(["quote", "assistance"]),
    expected_fingerprint: fingerprint,
    message: message.optional(),
  })
  .strict();
export const adminBody = z
  .object({
    cart_id: id,
    intent: z.enum(["quote", "assistance", "prepared_order"]),
    expected_fingerprint: fingerprint,
    justification: z.string().trim().min(1).max(2000),
    message: message.optional(),
    // The Buyer who receives the draft; defaults to the Cart owner.
    customer_id: id.optional(),
  })
  .strict();

function parse<T>(req: MedusaRequest, schema: z.ZodType<T>): T {
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
    );
  return parsed.data;
}
function idempotencyKey(req: MedusaRequest): string {
  const raw = req.headers["idempotency-key"];
  const key = Array.isArray(raw) ? raw[0] : raw;
  if (!key || !/^[A-Za-z0-9_.:-]{16,128}$/.test(key))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Send an Idempotency-Key header of 16 to 128 characters [A-Za-z0-9_.:-]",
    );
  return key;
}
const customerActor = (req: MedusaRequest): TransferActor => ({
  type: "customer",
  id: (req as any).auth_context?.actor_id,
});
function userActor(req: MedusaRequest): TransferActor {
  const auth = (req as any).auth_context;
  // Transfers record a named merchant; API keys have no person behind them.
  if (auth?.actor_type !== "user" || !auth.actor_id)
    forbidden("Cart transfers need a signed-in merchant user");
  return { type: "user", id: auth.actor_id };
}

/** Failure reasons a Store client may act on; anything else stays internal. */
const STORE_REASONS = new Set([
  "cart_completed",
  "cart_held",
  "cart_already_transferred",
  "cart_payment_engaged",
  "cart_shipping_unsupported",
  "cart_empty",
  "cart_shipping_address_unrecognized",
  "cart_billing_address_unrecognized",
  "hold_lost",
]);

async function transferBodyFor(
  scope: MedusaContainer,
  t: TransferRow,
  store: boolean,
) {
  const status = storeTransferStatus(t);
  let proposition: any = null;
  if (status === "completed" && t.proposition_id) {
    const p = await service(scope).retrieveProposition(t.proposition_id);
    proposition =
      store && !p.published_snapshot ? null : await project(scope, p, store);
  }
  const purchase = await getCartPurchaseState(scope, t.source_cart_id);
  return {
    transfer: store
      ? {
          ...toStoreTransfer(t),
          reason:
            status === "failed"
              ? STORE_REASONS.has(t.error_code ?? "")
                ? t.error_code
                : "transfer_failed"
              : undefined,
        }
      : { ...t, status },
    proposition,
    source_cart: { id: t.source_cart_id, purchase_state: purchase.state },
    // The cart is no longer purchasable once settled: the client clears its pointer
    // only if it still points at this cart, so a newer cart is never dropped.
    cart_pointer: {
      action:
        status === "completed" || status === "needs_attention"
          ? "compare_and_clear"
          : "keep",
      cart_id: t.source_cart_id,
    },
  };
}

async function respond(
  req: MedusaRequest,
  res: MedusaResponse,
  outcome: TransferOutcome,
  store: boolean,
) {
  const payload = await transferBodyFor(req.scope, outcome.transfer, store);
  const status = storeTransferStatus(outcome.transfer);
  if (status === "completed")
    return res.status(outcome.created ? 201 : 200).json(payload);
  if (status === "processing") {
    res.setHeader("Retry-After", "1");
    return res.status(202).json(payload);
  }
  return res.status(409).json({
    type: MedusaError.Types.CONFLICT,
    code:
      status === "failed"
        ? "cart_transfer_failed"
        : "cart_transfer_needs_attention",
    // A failure says nothing about the cart: source_cart.purchase_state is authoritative.
    message:
      status === "failed"
        ? "The cart could not be transferred; see source_cart.purchase_state"
        : "The transfer needs a merchant review; the cart stays reserved",
    ...payload,
  });
}

export async function storeCreateTransfer(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const actor = customerActor(req);
  const companyId = req.params.company_id;
  await requireCompany(req.scope, companyId, actor.id);
  const key = idempotencyKey(req);
  const input = parse(req, storeBody);
  const settings = await getQuoteSettings(req.scope);
  assertQuoteInitiation({ ...settings, customer_initiated:
    input.intent === "quote" ? settings.customer_initiated : settings.assistance }, "customer");
  const outcome = await startTransfer(medusaTransferPorts(req.scope), {
    company_id: companyId,
    actor,
    cart_id: input.cart_id,
    intent: input.intent,
    idempotency_key: key,
    expected_fingerprint: input.expected_fingerprint,
    message: input.message,
  });
  return respond(req, res, outcome, true);
}

export async function adminCreateTransfer(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const actor = userActor(req);
  const companyId = req.params.company_id;
  await assertActor(req.scope, actor, companyId);
  const key = idempotencyKey(req);
  const input = parse(req, adminBody);
  if (!(await getQuoteSettings(req.scope)).merchant_cart)
    forbidden("Merchant cart transfer is disabled");
  const outcome = await startTransfer(medusaTransferPorts(req.scope), {
    company_id: companyId,
    actor,
    cart_id: input.cart_id,
    intent: input.intent,
    idempotency_key: key,
    expected_fingerprint: input.expected_fingerprint,
    customer_id: input.customer_id,
    message: input.message,
    justification: input.justification,
  });
  return respond(req, res, outcome, false);
}

/** Status read that also resumes an interrupted transfer. A Buyer only sees the
 * transfers they started; anything else is a 404. */
export async function storeTransferDetail(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const actor = customerActor(req);
  const companyId = req.params.company_id;
  await requireCompany(req.scope, companyId, actor.id);
  const t = await service(req.scope)
    .retrieveCartTransfer(req.params.transfer_id)
    .catch(() => null);
  if (
    !t ||
    t.company_id !== companyId ||
    t.actor_type !== "customer" ||
    t.actor_id !== actor.id
  )
    notFound("Transfer");
  const driven = await driveTransfer(medusaTransferPorts(req.scope), t.id);
  return res.json(await transferBodyFor(req.scope, driven.transfer, true));
}

export async function adminTransferDetail(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const companyId = req.params.company_id;
  await b2b(req.scope).retrieveCompany(companyId);
  const t = await service(req.scope)
    .retrieveCartTransfer(req.params.transfer_id)
    .catch(() => null);
  if (!t || t.company_id !== companyId) notFound("Transfer");
  const driven = await driveTransfer(medusaTransferPorts(req.scope), t.id);
  return res.json(await transferBodyFor(req.scope, driven.transfer, false));
}

/** Operational columns only: no snapshot, request hash, fingerprint, key or free text. */
const PENDING_FIELDS = [
  "id",
  "company_id",
  "source_cart_id",
  "actor_type",
  "actor_id",
  "customer_id",
  "intent",
  "state",
  "draft_order_id",
  "proposition_id",
  "error_code",
  "operation_version",
  "hold_committed_at",
  "settled_at",
  "created_at",
  "updated_at",
];
const pendingQuery = z.object({
  state: z
    .enum([
      "started",
      "holding",
      "drafting",
      "drafted",
      "committed",
      "failed",
      "needs_recovery",
      "conflict_detected",
    ])
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

/** Admin read of the Company's unsettled transfers, including those waiting for a
 * merchant. Read-only: listing drives nothing and releases nothing. */
export async function adminListTransfers(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const companyId = req.params.company_id;
  await b2b(req.scope).retrieveCompany(companyId);
  const parsed = pendingQuery.safeParse(req.query ?? {});
  if (!parsed.success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      parsed.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
    );
  const { state, limit, offset } = parsed.data;
  const [rows, count] = await service(req.scope).listAndCountCartTransfers(
    { company_id: companyId, settled_at: null, ...(state ? { state } : {}) },
    {
      select: PENDING_FIELDS,
      take: limit,
      skip: offset,
      order: { updated_at: "ASC" },
    },
  );
  return res.json({
    cart_transfers: rows.map((t: any) => ({
      ...Object.fromEntries(PENDING_FIELDS.map((k) => [k, t[k] ?? null])),
      status: storeTransferStatus(t),
    })),
    count,
    limit,
    offset,
  });
}

/** Read-only eligibility and the fingerprint the client must send back. No lock is
 * taken: the POST re-checks everything under the Cart locks. */
async function preview(
  req: MedusaRequest,
  res: MedusaResponse,
  actor: TransferActor,
) {
  const scope = req.scope;
  const companyId = req.params.company_id;
  const ports = medusaTransferPorts(scope);
  const cart = await ports.access.loadCart(
    actor,
    companyId,
    req.params.cart_id,
  );
  const [hasOrder, purchase, legacy, live, settings, addresses] =
    await Promise.all([
      ports.cart.hasOrder(cart),
      ports.cart.purchaseState(cart.id),
      ports.store.legacyActive(companyId, cart.id),
      ports.store.findLive(cart.id),
      getQuoteSettings(scope),
      ports.access.addresses(companyId),
    ]);
  const blockers = transferBlockers({
    cart,
    hasOrder,
    purchaseState: purchase,
    legacyActive: legacy,
    liveTransfer: !!live,
    addresses,
  });
  const initiated =
    actor.type === "customer"
      ? settings.customer_initiated || settings.assistance
      : settings.merchant_cart;
  if (!initiated) blockers.push("transfer_initiation_disabled");
  return res.json({
    cart_id: cart.id,
    fingerprint: cartFingerprint(cart),
    eligible: blockers.length === 0,
    blockers,
    purchase_state: purchase.state,
    // Merchant only: the default addressee. Without one, the POST must name a
    // customer_id or it fails with cart_owner_missing.
    ...(actor.type === "user"
      ? { default_customer_id: cart.customer_id ?? null, delivery: await deliveryCapabilities(req.scope) }
      : {}),
  });
}

export async function storeTransferPreview(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  return preview(req, res, customerActor(req));
}

export async function adminTransferPreview(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  return preview(req, res, userActor(req));
}
