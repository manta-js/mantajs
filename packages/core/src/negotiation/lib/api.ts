import { deliveryDeferred, assertCheckoutDelivery, merchandiseSignature } from "./deferred-delivery";
import { nativeNegotiatedDraft } from "./draft-purchase";
import { installDraftPaymentGuard, withDraftPlacementInvocation } from "./draft-payment-guard";
import { advanceDraftAttempt, liveDraftAttempt, prepareNegotiatedDraftPlacement, storedDraftAttempt, verifyDraftAttempt } from "./draft-placement";
import { acceptProposition, publicAcceptance } from "./commercial-acceptance";
import { assertNegotiationOrderPlacement } from "./placement-role";
import { negotiationFeatures } from "./features";
import { randomUUID } from "node:crypto";
import { assertCheckoutContact } from "../../lib/checkout-contact";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { z } from "@medusajs/framework/zod";
import { requireCompany, requireCart } from "../../lib/context";
import { normalizeStorePath } from "../../lib/policy";
import {
  assertQuoteInitiation,
  assertQuoteOpen,
  quoteExpired,
  rfqItems,
} from "./quote-policy";
import { getQuoteSettings } from "./quote-settings";
import {
  updateOrderTaxLinesWorkflow,
  deleteDraftOrdersWorkflow,
} from "@medusajs/medusa/core-flows";
import {
  service,
  b2b,
  order,
  getProposition,
  project,
  locked,
  appendHistory,
  unavailable,
  query,
} from "./context";
import {
  assertRevision,
  assertTransition,
  commercialSignature,
  conflict,
  publicSnapshot,
} from "./policy";
import {
  createDraft,
  editDraft,
  pinShipping,
  resolveShippingEdit,
  validateNativeDraftOffer,
} from "./commerce";
import {
  assertCartOpenForCopy,
  assertPropositionTransferComplete,
  withCartLocks,
} from "./cart-transfer";
import { assertNoPendingNativeEdit } from "./pending-edit";
import { assertCommercialDraftMutable } from "./commercial-draft-guard";
import { confirmProposition } from "../workflows/confirm";
import { createLinkedProposition } from "./creation";
import { withPropositionLease } from "./lease";
import { adminFollowupView, schedulePaymentDue } from "./followup";
import {
  paymentCapability,
  optionalOrderSchedule as getOrderSchedule,
} from "./payment-capability";
const id = z.string().min(1).max(120);
const revisionSchema = z.number().int().min(1);
const commercial = z.object({
  email: z.string().trim().email().optional(),
  shipping_phone: z.string().trim().min(1).max(100).optional(),
  region_id: id,
  sales_channel_id: id,
  shipping_address_id: id.optional(),
  billing_address_id: id.optional(),
  items: z
    .array(
      z
        .object({
          variant_id: id,
          quantity: z.number().int().positive().max(100000),
          unit_price: z.number().finite().nonnegative().optional(),
        })
        .strict(),
    )
    .max(200),
  promo_codes: z.array(z.string().min(1).max(100)).max(50).optional(),
  shipping_option_id: id.nullable().optional(),
  custom_shipping_amount: z.number().finite().nonnegative().optional(),
});
const createSchema = commercial.extend({ customer_id: id }).strict();
const editSchema = commercial
  .partial()
  .extend({ revision: revisionSchema })
  .strict();
const revisionBody = z.object({ revision: revisionSchema }).strict();
const actor = (req: MedusaRequest) =>
  (req as any).auth_context.actor_id as string;
function body<T>(req: MedusaRequest, schema: z.ZodType<T>): T {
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
const companyId = (req: MedusaRequest) => req.params.company_id;
const propositionId = (req: MedusaRequest) =>
  req.params.proposition_id ?? req.params.quote_id;
export async function adminCollection(req: MedusaRequest, res: MedusaResponse) {
  const cid = companyId(req);
  await b2b(req.scope).retrieveCompany(cid);
  if (req.method === "GET") {
    const entries = await service(req.scope).listPropositions(
      {
        company_id: cid,
        origin: Object.entries(negotiationFeatures(req.scope))
          .filter(([, enabled]) => enabled)
          .map(([origin]) => origin),
      },
      { take: 100, order: { created_at: "DESC" } },
    );
    const payments = paymentCapability(req.scope);
    const policyReader =
      payments?.createPaymentPolicyReader(req.scope, cid) ??
      (async () => undefined);
    const bankProjections = await payments?.getBankTransferProjections(
      req.scope,
      entries.map((p) => p.draft_order_id),
    );
    return res.json({
      propositions: await Promise.all(
        entries.map(async (p) =>
          project(
            req.scope,
            p,
            false,
            await policyReader(p.draft_order_id),
            bankProjections?.get(p.draft_order_id),
          ),
        ),
      ),
    });
  }
  const input = body(req, createSchema);
  assertQuoteInitiation(await getQuoteSettings(req.scope), "merchant");
  if (!input.items.length) conflict("Add at least one item");
  await requireCompany(req.scope, cid, input.customer_id);
  const draft = await createDraft(req.scope, cid, input, actor(req));
  const p = await createLinkedProposition(
    req.scope,
    draft.id,
    () =>
      service(req.scope).createPropositionWithFollowup({
        proposition: {
          company_id: cid,
          customer_id: input.customer_id,
          draft_order_id: draft.id,
          status: "draft",
          origin: "merchant",
          entry_mode: "direct",
          intent: "prepared_order",
          revision: 1,
          history: [
            {
              action: "created",
              revision: 1,
              actor_id: actor(req),
              created_at: new Date().toISOString(),
            },
          ],
        },
        actor: { type: "user", id: actor(req) },
      }),
    () =>
      deleteDraftOrdersWorkflow(req.scope).run({
        input: { order_ids: [draft.id] },
      }),
  );
  // Created and linked: a projection or response failure leaves it in place.
  return res.status(201).json({ proposition: await project(req.scope, p) });
}
export async function adminDetail(req: MedusaRequest, res: MedusaResponse) {
  if (req.method === "GET") {
    const p = await getProposition(
      req.scope,
      companyId(req),
      propositionId(req),
    );
    return res.json({ proposition: await project(req.scope, p) });
  }
  const input = body(req, editSchema);
  const bound = await getProposition(
    req.scope,
    companyId(req),
    propositionId(req),
  );
  return withPropositionLease(req.scope, `draft:${bound.draft_order_id}`, () =>
    locked(req.scope, propositionId(req), async () => {
      const p = await getProposition(
        req.scope,
        companyId(req),
        propositionId(req),
      );
      assertRevision(p, input.revision);
      assertTransition(p.status, "edit");
      await assertCommercialDraftMutable(req.scope, p);
      const native = await order(req.scope, p.draft_order_id);
      const commercialInput = resolveShippingEdit(native, input);
      const { proposition: next } = await service(
        req.scope,
      ).applyCommercialFact({
        id: p.id,
        company_id: p.company_id,
        update: {
          status: "draft",
          revision: p.revision + 1,
          change_request: null,
          history: appendHistory(p, "editing", actor(req), {
            revision: p.revision + 1,
          }),
        },
        expect: { revision: p.revision, status: p.status },
        fact: "revision_changed",
        actor: { type: "user", id: actor(req) },
      });
      await editDraft(
        req.scope,
        native,
        commercialInput,
        actor(req),
        p.company_id,
      );
      return res.json({ proposition: await project(req.scope, next) });
    }),
  );
}
export async function publish(req: MedusaRequest, res: MedusaResponse) {
  const p = await getProposition(req.scope, companyId(req), propositionId(req));
  return withPropositionLease(req.scope, `draft:${p.draft_order_id}`, () =>
    publishOffer(req, res),
  );
}
async function publishOffer(req: MedusaRequest, res: MedusaResponse) {
  const input = body(
    req,
    revisionBody.extend({
      expires_at: z.string().datetime().nullable().optional(),
    }),
  );
  return locked(req.scope, propositionId(req), async () => {
    const p = await getProposition(
      req.scope,
      companyId(req),
      propositionId(req),
    );
    assertRevision(p, input.revision);
    await assertPropositionTransferComplete(req.scope, p);
    assertTransition(p.status, "publish");
    await assertCommercialDraftMutable(req.scope, p);
    const pendingEdits = await req.scope
      .resolve<any>(Modules.ORDER)
      .listOrderChanges(
        { order_id: p.draft_order_id, status: ["pending", "requested"] },
        { take: 1 },
      );
    if (pendingEdits.length)
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Save or cancel the native draft edit before making the offer available",
        "draft_edit_pending",
      );
    if (input.expires_at && new Date(input.expires_at).getTime() <= Date.now())
      conflict("Quote expiry must be in the future");
    // The original requester is provenance; current Company members may continue the quote.
    // validateCommercial below checks the Company independently of that requester.
    if (
      paymentCapability(req.scope) &&
      !(
        await paymentCapability(req.scope).getPaymentOptions(
          req.scope,
          p.company_id,
          p.draft_order_id,
        )
      ).length
    )
      conflict(
        "Configure at least one company payment option before publishing",
      );
    const beforePublish = await order(req.scope, p.draft_order_id);
    assertCheckoutContact(beforePublish);
    await validateNativeDraftOffer(req.scope, p.company_id, beforePublish, { requireDelivery: p.origin !== "merchant" });
    await pinShipping(req.scope, p.draft_order_id);
    await updateOrderTaxLinesWorkflow(req.scope).run({
      input: { order_id: p.draft_order_id },
    });
    const native = await order(req.scope, p.draft_order_id);
    if (!native.items.length || native.total <= 0)
      conflict("A proposition must contain a positive payable amount");
    if (
      p.origin !== "merchant" && native.items.some((i: any) => i.requires_shipping) &&
      !native.shipping_methods.length
    )
      conflict("Select delivery before publishing");
    const snapshot = { ...publicSnapshot(native), ...(p.origin === "merchant" && native.items.some((item: any) => item.requires_shipping !== false) && !native.shipping_methods?.length ? { delivery_deferred: { version: 1, merchandise_hash: merchandiseSignature(await nativeNegotiatedDraft(req.scope, p.draft_order_id)) } } : {}) };
    const { proposition: updated } = await service(
      req.scope,
    ).applyCommercialFact({
      id: p.id,
      company_id: p.company_id,
      update: {
        status: "published",
        published_snapshot: snapshot,
        change_request: null,
        expires_at: input.expires_at ? new Date(input.expires_at) : null,
        history: appendHistory(p, "published", actor(req), { snapshot }),
      },
      expect: { revision: p.revision, status: p.status },
      fact: "published",
      actor: { type: "user", id: actor(req) },
    });
    return res.json({ proposition: await project(req.scope, updated) });
  });
}
/** Shared retained RFQ decision; callers already hold the proposition lease and
 * have loaded/authorized the current Company-bound record. No nested HTTP dispatch. */
async function cancelRequest(
  req: MedusaRequest,
  p: any,
  input: { revision: number; message?: string },
  store: boolean,
  reason?: "customer_rejected",
) {
  if (p.origin !== "customer") conflict("Only quote requests can be cancelled");
  assertRevision(p, input.revision);
  // Recheck identity/access before this helper; retry preserves the first decision.
  if (p.status === "cancelled") return p;
  assertTransition(p.status, "cancel");
  await assertCommercialDraftMutable(req.scope, p);
  const { proposition } = await service(req.scope).applyCommercialFact({
    id: p.id,
    company_id: p.company_id,
    expect: { revision: p.revision, status: p.status },
    update: {
      status: "cancelled",
      history: appendHistory(p, "cancelled", actor(req), {
        message: input.message,
        ...(reason ? { reason } : {}),
      }),
    },
    fact: "cancelled",
    actor: { type: store ? "customer" : "user", id: actor(req) },
  });
  return proposition;
}
export async function cancel(req: MedusaRequest, res: MedusaResponse) {
  const store = /^\/store\//i.test(normalizeStorePath(req.originalUrl));
  const input = body(
    req,
    revisionBody.extend({
      message: z.string().trim().min(1).max(4000).optional(),
    }),
  );
  return locked(req.scope, propositionId(req), async () => {
    const p = await getProposition(
      req.scope,
      companyId(req),
      propositionId(req),
      store ? actor(req) : undefined,
      store,
    );
    const updated = await cancelRequest(req, p, input, store);
    return res.json({ proposition: await project(req.scope, updated, store, undefined, undefined, store ? actor(req) : undefined) });
  });
}
export async function withdraw(req: MedusaRequest, res: MedusaResponse) {
  const input = body(req, revisionBody);
  return locked(req.scope, propositionId(req), async () => {
    const p = await getProposition(
      req.scope,
      companyId(req),
      propositionId(req),
    );
    assertRevision(p, input.revision);
    assertTransition(p.status, "withdraw");
    await assertCommercialDraftMutable(req.scope, p);
    // Terminal for the offer only: the source Cart is never touched here.
    const { proposition: updated } = await service(
      req.scope,
    ).applyCommercialFact({
      id: p.id,
      company_id: p.company_id,
      update: {
        status: "withdrawn",
        history: appendHistory(p, "withdrawn", actor(req)),
      },
      expect: { revision: p.revision, status: p.status },
      fact: "withdrawn",
      actor: { type: "user", id: actor(req) },
    });
    return res.json({ proposition: await project(req.scope, updated) });
  });
}
export async function storeCollection(req: MedusaRequest, res: MedusaResponse) {
  const cid = companyId(req);
  await requireCompany(req.scope, cid, actor(req));
  if (req.method === "POST") return createRfq(req, res);
  const { offset, limit } = pagination(req);
  // SQL NULL and JSONB literal null both represent an absent public snapshot.
  // Build this fragment per call: MikroORM consumes its registered cache key.
  const sharedSnapshot = raw(
    (alias) => `${alias}.published_snapshot <> 'null'::jsonb`,
  );
  const [entries, count] = await service(req.scope).listAndCountPropositions(
    {
      company_id: cid,
      origin: Object.entries(negotiationFeatures(req.scope))
        .filter(([, enabled]) => enabled)
        .map(([origin]) => origin),
      stage: { $ne: "preparation" },
      // Apply Store visibility before counting/slicing. A merchant may close an
      // unshared preparation; stage alone therefore does not grant visibility.
      $or: [
        { origin: "customer" },
        { [sharedSnapshot.toString()]: [] },
        { status: "confirmed" },
      ],
      status: [
        "draft",
        "requested",
        "published",
        "changes_requested",
        "confirmed",
        "withdrawn",
        "cancelled",
        "customer_rejected",
        "merchant_rejected",
      ],
    },
    { skip: offset, take: limit, order: { created_at: "DESC", id: "DESC" } },
  );
  const payments = paymentCapability(req.scope);
  const policyReader =
    payments?.createPaymentPolicyReader(req.scope, cid) ??
    (async () => undefined);
  const bankProjections = await payments?.getBankTransferProjections(
    req.scope,
    entries.map((p) => p.draft_order_id),
  );
  return res.json({
    propositions: await Promise.all(
      entries.map(async (p) =>
        project(
          req.scope,
          p,
          true,
          await policyReader(p.draft_order_id),
          bankProjections?.get(p.draft_order_id),
          actor(req),
        ),
      ),
    ),
    count,
    offset,
    limit,
  });
}
export async function storeDetail(req: MedusaRequest, res: MedusaResponse) {
  const p = await getProposition(
    req.scope,
    companyId(req),
    propositionId(req),
    actor(req),
    true,
  );
  return res.json({ proposition: await project(req.scope, p, true, undefined, undefined, actor(req)) });
}
async function createRfq(req: MedusaRequest, res: MedusaResponse) {
  const input = body(
    req,
    z
      .object({
        cart_id: id,
        message: z.string().trim().min(1).max(4000).optional(),
      })
      .strict(),
  );
  assertQuoteInitiation(await getQuoteSettings(req.scope), "customer");
  const cid = companyId(req),
    buyer = actor(req);
  const copyCart = async () => {
    const cart = await requireCart(req.scope, cid, input.cart_id, buyer);
    if (cart.completed_at) conflict("A completed cart cannot request a quote");
    const existingEntries = await service(req.scope).listPropositions({
      company_id: cid,
      source_cart_id: cart.id,
      status: ["requested", "draft", "published", "changes_requested"],
    });
    const existing = existingEntries.find(
      (entry) => !entry.transfer_id && !quoteExpired(entry),
    );
    if (existing)
      return res.json({
        proposition: await project(req.scope, existing, true, undefined, undefined, actor(req)),
      });
    await assertCartOpenForCopy(req.scope, cart.id);
    const addresses = await b2b(req.scope).listCompanyAddresses({
      company_id: cid,
    });
    const sameAddress = (left: any, right: any) =>
      ["address_1", "postal_code", "city", "country_code"].every(
        (k) => (left?.[k] ?? "") === (right?.[k] ?? ""),
      );
    const shipping = addresses.find(
      (a: any) =>
        a.kind === "shipping" && sameAddress(a, cart.shipping_address),
    );
    const billing = addresses.find(
      (a: any) => a.kind === "billing" && sameAddress(a, cart.billing_address),
    );
    if (!shipping || !billing)
      conflict(
        "Select company shipping and billing addresses before requesting a quote",
      );
    if (cart.shipping_methods?.length > 1)
      conflict(
        "This quote editor currently supports one shipping profile; request separate quotes for different shipping profiles",
      );
    const { data: source } = await query(req.scope).graph({
      entity: "cart",
      fields: ["id", "promotions.code"],
      filters: { id: cart.id },
    });
    const draft = await createDraft(
      req.scope,
      cid,
      {
        customer_id: buyer,
        origin: "store",
        email: cart.email,
        shipping_phone: cart.shipping_address?.phone,
        region_id: cart.region_id,
        sales_channel_id: cart.sales_channel_id,
        shipping_address_id: shipping.id,
        billing_address_id: billing.id,
        items: rfqItems(cart),
        shipping_option_id: cart.shipping_methods?.[0]?.shipping_option_id,
        promo_codes: ((source[0] as any)?.promotions ?? []).map(
          (p: any) => p.code,
        ),
      },
      buyer,
    );
    const p = await createLinkedProposition(
      req.scope,
      draft.id,
      () =>
        service(req.scope).createPropositionWithFollowup({
          proposition: {
            company_id: cid,
            customer_id: buyer,
            draft_order_id: draft.id,
            status: "requested",
            origin: "customer",
            entry_mode: "copy",
            intent: "quote",
            source_cart_id: cart.id,
            revision: 1,
            published_snapshot: publicSnapshot(draft),
            history: [
              {
                action: "requested",
                revision: 1,
                actor_id: buyer,
                created_at: new Date().toISOString(),
                message: input.message,
              },
            ],
          },
          actor: { type: "customer", id: buyer },
          message: input.message
            ? { author_id: buyer, author_type: "customer", text: input.message }
            : null,
        }),
      () =>
        deleteDraftOrdersWorkflow(req.scope).run({
          input: { order_ids: [draft.id] },
        }),
    );
    // Created and linked: a projection or response failure leaves it in place.
    return res
      .status(201)
      .json({ proposition: await project(req.scope, p, true, undefined, undefined, actor(req)) });
  };
  // Legacy copy: the Cart stays purchasable. The Cart locks (after rfq-cart, never
  // before) keep it from racing a transfer claim on the same Cart.
  return locked(req.scope, `rfq-cart:${input.cart_id}`, () =>
    withCartLocks(req.scope, input.cart_id, copyCart),
  );
}
export async function quoteMessage(req: MedusaRequest, res: MedusaResponse) {
  const store = /^\/store\//i.test(normalizeStorePath(req.originalUrl));
  const execute = async () => {
    const p = await getProposition(
      req.scope,
      companyId(req),
      propositionId(req),
      store ? actor(req) : undefined,
      store,
    );
    if (req.method === "GET") {
      const query = z
        .object({
          offset: z.coerce.number().int().nonnegative().default(0),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        })
        .safeParse(req.query);
      if (!query.success) conflict("Invalid message pagination");
      const [messages, count] = await service(
        req.scope,
      ).listAndCountQuoteMessages(
        { quote_id: p.id },
        {
          skip: query.data.offset,
          take: query.data.limit,
          order: { created_at: "ASC" },
        },
      );
      return res.json({
        messages,
        count,
        offset: query.data.offset,
        limit: query.data.limit,
      });
    }
    if (req.method === "POST") {
      const input = body(
        req,
        z
          .object({
            revision: revisionSchema,
            text: z.string().trim().min(1).max(4000),
          })
          .strict(),
      );
      assertRevision(p, input.revision);
      if (
        [
          "withdrawn",
          "cancelled",
          "customer_rejected",
          "merchant_rejected",
        ].includes(p.status)
      )
        conflict("This quote is closed");
      // A customer message hands the next action to the merchant; a merchant message is
      // journaled only. After a confirmation the offer stays closed either way.
      const { proposition } = await service(req.scope).applyCommercialFact({
        id: p.id,
        company_id: p.company_id,
        // The revision its author saw: an edit in between refuses the message.
        expect: { revision: input.revision },
        fact: store ? "customer_message" : null,
        actor: { type: store ? "customer" : "user", id: actor(req) },
        message: {
          author_id: actor(req),
          author_type: store ? "customer" : "merchant",
          text: input.text,
        },
        payment_due: await paymentDue(req, p),
      });
      return res.json({
        proposition: await project(req.scope, proposition, store, undefined, undefined, store ? actor(req) : undefined),
      });
    }
    return res.json({ proposition: await project(req.scope, p, store, undefined, undefined, store ? actor(req) : undefined) });
  };
  return req.method === "GET"
    ? execute()
    : locked(req.scope, propositionId(req), execute);
}
/** Whether a confirmed order has an amount due now. No schedule: nothing to await. */
async function paymentDue(req: MedusaRequest, p: any) {
  if (p.status !== "confirmed" || !p.order_id) return false;
  return getOrderSchedule(req.scope, p.order_id)
    .then((view) => schedulePaymentDue(view))
    .catch(() => false);
}
const page = z
  .object({
    offset: z.coerce.number().int().nonnegative().max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
function pagination(req: MedusaRequest) {
  const parsed = page.safeParse(req.query ?? {});
  if (!parsed.success) conflict("Invalid pagination");
  return parsed.data;
}
/** Follow-up writes and notes name a merchant user; an API key has no such identity. */
function merchantUser(req: MedusaRequest) {
  const auth = (req as any).auth_context;
  if (auth?.actor_type !== "user" || !auth.actor_id)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "A merchant user session is required",
    );
  return auth.actor_id as string;
}
const followupChangeSchema = z
  .object({
    expected_version: z.number().int().min(1),
    action: z.string().min(1).max(60).nullable().optional(),
    assignee_user_id: id.nullable().optional(),
    due_at: z.string().min(1).max(40).nullable().optional(),
    intent: z.string().min(1).max(40).optional(),
  })
  .strict();
export async function followup(req: MedusaRequest, res: MedusaResponse) {
  if (req.method === "GET") {
    const p = await getProposition(
      req.scope,
      companyId(req),
      propositionId(req),
    );
    return res.json({
      followup: adminFollowupView(p, { payment_due: await paymentDue(req, p) }),
    });
  }
  const user = merchantUser(req);
  const input = body(req, followupChangeSchema);
  if (input.assignee_user_id)
    await req.scope
      .resolve<any>(Modules.USER)
      .retrieveUser(input.assignee_user_id)
      .catch(() => {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "assignee_user_id is not a merchant user",
        );
      });
  return locked(req.scope, propositionId(req), async () => {
    const p = await getProposition(
      req.scope,
      companyId(req),
      propositionId(req),
    );
    const payment_due = await paymentDue(req, p);
    const updated = await service(req.scope).changeFollowup({
      id: p.id,
      company_id: p.company_id,
      change: input,
      actor: { type: "user", id: user },
      payment_due,
    });
    return res.json({ followup: adminFollowupView(updated, { payment_due }) });
  });
}
export async function followupJournal(req: MedusaRequest, res: MedusaResponse) {
  const { offset, limit } = pagination(req);
  const p = await getProposition(req.scope, companyId(req), propositionId(req));
  const [entries, count] = await service(req.scope).listFollowupJournal({
    id: p.id,
    company_id: p.company_id,
    offset,
    limit,
  });
  return res.json({ entries, count, offset, limit });
}
export async function notes(req: MedusaRequest, res: MedusaResponse) {
  if (req.method === "GET") {
    const { offset, limit } = pagination(req);
    const p = await getProposition(
      req.scope,
      companyId(req),
      propositionId(req),
    );
    const [rows, count] = await service(req.scope).listPropositionNotes({
      id: p.id,
      company_id: p.company_id,
      offset,
      limit,
    });
    return res.json({ notes: rows, count, offset, limit });
  }
  const author = merchantUser(req);
  const input = body(
    req,
    z.object({ text: z.string().trim().min(1).max(4000) }).strict(),
  );
  return locked(req.scope, propositionId(req), async () => {
    const p = await getProposition(
      req.scope,
      companyId(req),
      propositionId(req),
    );
    const note = await service(req.scope).addInternalNote({
      id: p.id,
      company_id: p.company_id,
      author_user_id: author,
      text: input.text,
    });
    return res.status(201).json({ note });
  });
}
export async function reject(req: MedusaRequest, res: MedusaResponse) {
  const store = /^\/store\//i.test(normalizeStorePath(req.originalUrl));
  const input = body(
    req,
    revisionBody.extend({
      message: z.string().trim().min(1).max(4000).optional(),
    }),
  );
  return locked(req.scope, propositionId(req), async () => {
    const p = await getProposition(
      req.scope,
      companyId(req),
      propositionId(req),
      store ? actor(req) : undefined,
      store,
    );
    // Existing storefronts refuse RFQs through /reject. Preserve that entry
    // point while recording the same terminal cancellation as explicit /cancel.
    // Merchant-origin Sales Proposals and Admin refusals retain their contract.
    if (store && p.origin === "customer") {
      const updated = await cancelRequest(
        req,
        p,
        input,
        true,
        "customer_rejected",
      );
      return res.json({ proposition: await project(req.scope, updated, true, undefined, undefined, actor(req)) });
    }
    assertRevision(p, input.revision);
    assertQuoteOpen(p);
    assertTransition(p.status, "reject");
    await assertCommercialDraftMutable(req.scope, p);
    const status = store ? "customer_rejected" : "merchant_rejected";
    // Terminal for the offer only: the source Cart is never touched here.
    const { proposition: updated } = await service(
      req.scope,
    ).applyCommercialFact({
      id: p.id,
      company_id: p.company_id,
      update: {
        status,
        history: appendHistory(p, status, actor(req), {
          message: input.message,
        }),
      },
      expect: { revision: p.revision, status: p.status },
      fact: "rejected",
      actor: { type: store ? "customer" : "user", id: actor(req) },
    });
    return res.json({ proposition: await project(req.scope, updated, store, undefined, undefined, store ? actor(req) : undefined) });
  });
}
export async function requestChange(req: MedusaRequest, res: MedusaResponse) {
  const input = body(
    req,
    z
      .object({
        revision: revisionSchema,
        message: z.string().trim().min(1).max(4000),
      })
      .strict(),
  );
  return locked(req.scope, propositionId(req), async () => {
    const p = await getProposition(
      req.scope,
      companyId(req),
      propositionId(req),
      actor(req),
      true,
    );
    assertRevision(p, input.revision);
    assertQuoteOpen(p);
    assertTransition(p.status, "request-change");
    await assertCommercialDraftMutable(req.scope, p);
    const { proposition: updated } = await service(
      req.scope,
    ).applyCommercialFact({
      id: p.id,
      company_id: p.company_id,
      update: {
        status: "changes_requested",
        change_request: input.message,
        history: appendHistory(p, "changes_requested", actor(req), {
          message: input.message,
        }),
      },
      expect: { revision: p.revision, status: p.status },
      fact: "changes_requested",
      actor: { type: "customer", id: actor(req) },
    });
    return res.json({ proposition: await project(req.scope, updated, true, undefined, undefined, actor(req)) });
  });
}
/** Commercial agreement only: neither payment initialization nor native conversion. */
export async function accept(req: MedusaRequest, res: MedusaResponse) {
  const input = body(req, z.object({ revision: revisionSchema, draft_version: z.number().int().min(1).optional() }).strict());
  const acceptance = await acceptProposition(req.scope, { company_id: companyId(req), proposition_id: propositionId(req), customer_id: actor(req), revision: input.revision, draft_version: input.draft_version });
  const p = await getProposition(req.scope, companyId(req), propositionId(req), actor(req), true);
  return res.json({ proposition: await project(req.scope, p, true, undefined, undefined, actor(req)), acceptance: publicAcceptance(acceptance), order: null, placement: { resource_reference: { type: "draft_order", id: p.draft_order_id }, state: "not_started" } });
}

async function replyDraftPlacement(req: MedusaRequest, res: MedusaResponse, p: any, saved: any, attempt: any) {
  const checked = await verifyDraftAttempt(req.scope, attempt, actor(req));
  if (checked.order.is_draft_order === true && ["provider_pending", "reconciliation_required"].includes(attempt.state)) return res.json({ proposition: await project(req.scope, p, true, undefined, undefined, actor(req)), order: null, payment_schedule: null, placement: { state: "reconciliation_required", resume_available: false, requires_action: false } });
  if (checked.order.is_draft_order === true) {
    const sessions = [];
    for (const item of saved.payments ?? []) {
      let session = await req.scope.resolve<any>(Modules.PAYMENT).retrievePaymentSession(item.session.id);
      if (!["authorized", "pending_authorization", "canceled", "error"].includes(session.status)) {
        await req.scope.resolve<any>(Modules.PAYMENT).authorizePaymentSession(session.id, {});
        session = await req.scope.resolve<any>(Modules.PAYMENT).retrievePaymentSession(session.id);
      }
      sessions.push({ id: session.id, provider_id: session.provider_id, status: session.status, data: session.data });
    }
    if (sessions.some(session => !["authorized", "pending_authorization"].includes(session.status))) return res.json({ proposition: await project(req.scope, p, true, undefined, undefined, actor(req)), order: null, payment_schedule: null, placement: { state: sessions.some(session => session.status === "requires_more") ? "requires_action" : "pending", resume_available: true, requires_action: sessions.some(session => session.status === "requires_more") }, payment_sessions: sessions });
  }
  const updated = await confirmProposition(req.scope, { ...saved, draft_placement_attempt_id: attempt.id });
  return res.json({ proposition: await project(req.scope, updated, true, undefined, undefined, actor(req)), order: publicSnapshot(await order(req.scope, p.draft_order_id)), payment_schedule: await getOrderSchedule(req.scope, p.draft_order_id) });
}
export async function confirm(req: MedusaRequest, res: MedusaResponse) {
  installDraftPaymentGuard(req.scope);
  const payments = paymentCapability(req.scope);
  const input = body(
    req,
    z
      .object({
        revision: revisionSchema,
        payment_code: z.string().min(1).max(100).optional(),
        payment_policy_version: z.number().int().nonnegative().optional(),
        payment_data: z.record(z.string(), z.unknown()).optional(),
      })
      .strict(),
  );
  return locked(req.scope, propositionId(req), async () => {
    const p = await getProposition(
      req.scope,
      companyId(req),
      propositionId(req),
      actor(req),
      true,
    );
    assertRevision(p, input.revision);
    if (p.status === "confirmed") {
      if (
        (input.payment_code !== undefined && (p.payment_code ?? undefined) !== input.payment_code) ||
        p.confirmed_by !== actor(req)
      )
        conflict(
          "This proposition was already confirmed with another payment or buyer",
        );
      return res.json({
        proposition: await project(req.scope, p, true, undefined, undefined, actor(req)),
        order: publicSnapshot(await order(req.scope, p.order_id!)),
        payment_schedule: await getOrderSchedule(req.scope, p.order_id!),
      });
    }
    const previous = await liveDraftAttempt(req.scope, p.draft_order_id);
    if (previous?.confirmation_input?.signature) {
      if (input.payment_code !== undefined && (previous.confirmation_input.payment_code ?? undefined) !== input.payment_code) conflict("Resume the original payment option");
      return replyDraftPlacement(req, res, p, previous.confirmation_input, previous);
    }
    assertQuoteOpen(p);
    await assertPropositionTransferComplete(req.scope, p);
    assertTransition(p.status, "confirm");
    await assertNoPendingNativeEdit(req.scope, p);
    await assertNegotiationOrderPlacement(req.scope, p.company_id, actor(req));
    await updateOrderTaxLinesWorkflow(req.scope).run({
      input: { order_id: p.draft_order_id },
    });
    const current = await order(req.scope, p.draft_order_id);
    if (deliveryDeferred(p)) assertCheckoutDelivery(p, await nativeNegotiatedDraft(req.scope, p.draft_order_id), actor(req));
    const signature = commercialSignature(deliveryDeferred(p) ? current : p.published_snapshot);
    if (commercialSignature(current) !== signature)
      conflict(
        "Prices, taxes or delivery changed; ask the merchant for an updated proposition",
      );
    if (payments && !input.payment_code)
      conflict("Select a company payment option");
    if (!payments && input.payment_code)
      conflict("Company payment options are unavailable");
    const prepared = payments
      ? await payments.prepareOrderSchedule(req.scope, {
          company_id: p.company_id,
          method_code: input.payment_code,
          total: Number(current.total),
          currency_code: current.currency_code,
          anchor: new Date().toISOString(),
          policy_version: input.payment_policy_version,
          resource_id: p.draft_order_id,
        })
      : null;
    if (
      payments &&
      (
        await payments.requirePaymentOption(
          req.scope,
          p.company_id,
          input.payment_code,
          p.draft_order_id,
        )
      ).terms &&
      input.payment_policy_version === undefined
    )
      conflict("Review the company payment terms before confirming");
    const core = b2b(req.scope);
    const [binding] = await core.listOrderContexts({
      order_id: p.draft_order_id,
    });
    if (!binding) {
      const company = await core.retrieveCompany(p.company_id);
      await core.attachOrderContext({
        order_id: p.draft_order_id,
        company_id: p.company_id,
        customer_id: actor(req),
        origin: "store",
        placed_by_actor_type: "customer",
        placed_by_actor_id: actor(req),
        snapshot_version: 1,
        snapshot: {
          company: {
            id: company.id,
            name: company.name,
            slug: company.slug,
            currency_code: company.currency_code,
          },
          billing_address: current.billing_address,
          shipping_address: current.shipping_address,
          contact_email: current.email || null,
          proposition_id: p.id,
          revision: p.revision,
        },
      });
    }
    const [accepted] = await service(req.scope).listPropositionAcceptances({ proposition_id: p.id, company_id: p.company_id, revision: p.revision }, { take: 1 });
    if (!accepted && deliveryDeferred(p)) conflict("Accept the current final delivery total before placing this proposal");
    if (!accepted) await acceptProposition(req.scope, { company_id: p.company_id, proposition_id: p.id, customer_id: actor(req), revision: p.revision });
    let placement = await prepareNegotiatedDraftPlacement(req.scope, { company_id: p.company_id, customer_id: actor(req), draft_order_id: p.draft_order_id });
    const saved = { proposition_id: p.id, order_id: p.draft_order_id, customer_id: actor(req), payment_code: input.payment_code, revision: p.revision, attempt: placement.id, signature, prepared, payments: [] as any[], draft_placement_attempt_id: placement.id };
    placement = await advanceDraftAttempt(req.scope, placement, { confirmation_input: { ...placement.confirmation_input, ...saved } });
    // Initial receipts and original server input are durable before the first provider call.
    const initial = payments
      ? await withDraftPlacementInvocation<any>(placement.id, "payment", () => payments.prepareInitialPayment(req.scope, p.draft_order_id, prepared, actor(req), input.payment_data ?? {}))
      : { payments: [] };
    placement = await storedDraftAttempt(req.scope, placement.id);
    saved.payments = initial.payments;
    placement = await advanceDraftAttempt(req.scope, placement, { state: "session_bound", confirmation_input: { ...placement.confirmation_input, ...saved } });
    return replyDraftPlacement(req, res, p, saved, placement);
  });
}
