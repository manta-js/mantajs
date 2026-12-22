import { deliveryDeferred, assertCheckoutDelivery, assertDeferredMerchandise } from "./deferred-delivery";
import { nativeNegotiatedDraft } from "./draft-purchase";
import { assertGlobalAdminContext } from "@mantajs/core/lib/authorize-admin";
import { merchantPlacementKey, type MerchantPlacement } from "./merchant-placement";
import { confirmMerchantProposition } from "../workflows/confirm";
import { assertCommercialDraftMutable } from "./commercial-draft-guard";
import { assertNoPendingNativeEdit } from "./pending-edit";
import { assertRevision, commercialSignature } from "./policy";
import { assertQuoteOpen } from "./quote-policy";
import { draftProposalObservation } from "./draft-proposal-observation";
import { assertSalesCompany, enrichSalesContext, withSalesFilter } from "@mantajs/core/sales-scope";
import { assertNegotiationOrigin } from "./features";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { z } from "@medusajs/framework/zod";
import { readCompanyDraft } from "@mantajs/core/lib/drafts";
import { scopedOrderFilters } from "@mantajs/core/lib/order-segmentation";
import { b2b, service, query, project, order, appendHistory } from "./context";
import { withPropositionLease } from "./lease";
import { publish } from "./api";
import { assertQuoteInitiation } from "./quote-policy";
import { getQuoteSettings } from "./quote-settings";
import { lifecycleView } from "./lifecycle";
import { deliveryCapabilities } from "./delivery";
const key = z.string().min(1).max(120);
const listSchema = z
  .object({
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    q: z.string().trim().max(200).optional(),
    company_id: key.optional(),
    order_id: key.optional(),
    view: z.enum(["inbox", "sent", "history"]).optional(),
    origin: z.enum(["merchant", "customer"]).optional(),
    intent: z.enum(["quote", "assistance", "prepared_order"]).optional(),
    order: z.enum(["created_at", "-created_at"]).default("-created_at"),
    expected_actor: z.enum(["merchant", "customer"]).optional(),
    status: z
      .enum([
        "draft",
        "requested",
        "published",
        "changes_requested",
        "confirmed",
        "withdrawn",
        "cancelled",
        "customer_rejected",
        "merchant_rejected",
      ])
      .optional(),
    stage: z.enum(["negotiation", "ordered", "closed"]).optional(),
  })
  .strict();
function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const p = schema.safeParse(input);
  if (!p.success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      p.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    );
  return p.data;
}
function notFound(): never {
  throw new MedusaError(
    MedusaError.Types.NOT_FOUND,
    "Commercial record not found",
  );
}
const actor = (req: MedusaRequest) =>
  (req as any).auth_context?.actor_id as string;
export async function globalProposition(req: MedusaRequest) {
  const p = await service(req.scope)
    .retrieveProposition(req.params.id)
    .catch(() => null);
  if (!p || p.stage === "preparation") notFound();
  assertNegotiationOrigin(req.scope, p.origin);
  await b2b(req.scope).retrieveCompany(p.company_id);
  return p;
}
// Collection previews contain only the latest 100. Detail and order activity
// need the full thread, including earlier revisions, in stable chronological order.
async function negotiationMessages(scope: MedusaRequest["scope"], id: string, preview: any[]) {
  if (preview.length < 100) return preview;
  const messages: typeof preview = [];
  for (;;) {
    const page = await service(scope).listQuoteMessages(
      { quote_id: id },
      { skip: messages.length, take: 100, order: { created_at: "ASC", id: "ASC" } },
    );
    messages.push(...page);
    if (page.length < 100) return messages;
  }
}
async function enrich(req: MedusaRequest, p: any) {
  const projection = await project(req.scope, p);
  if (req.query?.order_id || req.params?.id) {
    projection.messages = await negotiationMessages(req.scope, p.id, projection.messages);
  }
  const company = await b2b(req.scope).retrieveCompany(p.company_id);
  return {
    ...projection,
    ...lifecycleView(p),
    delivery: await deliveryCapabilities(req.scope),
    company,
    display_id: projection.draft_order?.display_id,
    contact: projection.draft_order?.email ?? null,
  };
}
function searchFilter(q?: string) {
  if (!q) return {};
  const term = `%${q.replace(/^#/, "")}%`;
  const predicate = raw(
    (alias) =>
      `(${alias}.id ilike ? or ${alias}.draft_order_id ilike ? or exists (select 1 from b2b_company c where c.id = ${alias}.company_id and c.deleted_at is null and c.name ilike ?) or exists (select 1 from "order" o where o.id = ${alias}.draft_order_id and o.deleted_at is null and (o.email ilike ? or cast(o.display_id as text) ilike ?)))`,
    [term, term, term, term, term],
  );
  return { [predicate.toString()]: [] };
}
export async function commercialCollection(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const input = parse(listSchema, req.query);

  const filters: any = {
    ...(input.order_id ? { order_id: input.order_id } : {}),
    ...(input.origin ? { origin: input.origin } : {}),
    ...(input.intent ? { intent: input.intent } : {}),
    stage: input.stage ?? { $ne: "preparation" },
    ...(input.company_id ? { company_id: input.company_id } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...searchFilter(input.q),
  };
  if (input.view) {
    // All list predicates precede count and pagination, including expiry.
    const view = raw((alias) => {
      const active = `${alias}.stage = 'negotiation' and (${alias}.expires_at is null or ${alias}.expires_at > now())`;
      if (input.view === "history") return `not (${active})`;
      const sent = `${alias}.status = 'published'`;
      return `(${active}) and ${input.view === "sent" ? sent : "not (" + sent + ")"}`;
    });
    filters[view.toString()] = [];
  }
  if (input.expected_actor) {
    const actions =
      input.expected_actor === "merchant"
        ? [
            "prepare_offer",
            "review_request",
            "review_customer_changes",
            "review_customer_message",
            "follow_up_customer",
          ]
        : ["await_customer_response", "await_payment"];
    const predicate = raw(
      (alias) =>
        `${alias}.follow_up_state = 'open' and ${alias}.follow_up_revision = ${alias}.revision and (${alias}.follow_up_action = 'review_customer_message' or ${alias}.status not in ('requested', 'published', 'changes_requested') or ${alias}.expires_at is null or ${alias}.expires_at > now())`,
    );
    filters[predicate.toString()] = [];
    filters.follow_up_action = actions;
  }
  const [rows, count] = await service(req.scope).listAndCountPropositions(
    withSalesFilter(req.scope, filters, "owned"),
    {
      skip: input.offset,
      take: input.limit,
      order: {
        created_at: input.order === "created_at" ? "ASC" : "DESC",
        id: "ASC",
      },
    },
  );
  const propositions = await enrichSalesContext(
    req.scope,
    await Promise.all(rows.map((p) => enrich(req, p))),
  );
  return res.json({
    propositions,

    count,
    offset: input.offset,
    limit: input.limit,
  });
}
export async function commercialDetail(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const p = await globalProposition(req);
  return res.json({ proposition: await enrich(req, p) });
}
export async function printPublishedOffer(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const p = await globalProposition(req);
  if (!p.published_snapshot) notFound();
  const last = (p.history ?? [])
    .filter((h: any) => h.action === "published")
    .at(-1);
  return res.json({
    proposition: {
      id: p.id,
      origin: p.origin,
      company_id: p.company_id,
      status: p.status,
      revision:
        last?.revision ?? (p.status === "published" ? p.revision : null),
      expires_at: p.expires_at,
      published_snapshot: p.published_snapshot,
      company: await b2b(req.scope).retrieveCompany(p.company_id),
    },
  });
}
/** Apply before Core's native Order pagination/count, never after slicing rows. */
export function excludeNegotiatingDrafts(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: () => void,
) {
  const predicate = raw(
    (alias) =>
      `not exists (select 1 from b2b_proposition p where p.draft_order_id = ${alias}.id and p.deleted_at is null and p.stage <> 'preparation') and not exists (select 1 from b2b_cart_transfer t where t.draft_order_id = ${alias}.id and t.deleted_at is null and t.state <> 'failed' and (t.state <> 'committed' or t.hold_committed_at is null))`,
  );
  // companyDraftListInput consumes company_id for the attribution predicate.
  // Nesting it under $and would send it to the native Order query.
  const { company_id, ...filters } = req.filterableFields ?? {};
  req.filterableFields = {
    ...scopedOrderFilters(filters, { [predicate.toString()]: [] }),
    ...(company_id !== undefined ? { company_id } : {}),
  };
  next();
}
/** Adopt a native Company draft. Never creates/deletes/replaces the native Order. */
export async function shareCompanyDraft(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const input = parse(
    z
      .object({
        revision: z.number().int().min(1).optional(),
        intent: z.enum(["prepared_order", "quote"]).optional(),
        draft_version: z.number().int().min(1).optional(),
        message: z.string().trim().min(1).max(4000).optional(),
        notify_email: z.boolean().optional(),
        expires_at: z.string().datetime().nullable().optional(),
      })
      .strict(),
    req.body ?? {},
  );
  const draftId = req.params.id;
  return withPropositionLease(req.scope, `draft:${draftId}`, async () => {
    const draft = (await readCompanyDraft(req.scope, draftId)) as any;
    const companyId = draft.b2b_context.company_id;
    await assertSalesCompany(req.scope, companyId);
    if (
      input.draft_version !== undefined &&
      input.draft_version !== draft.version
    )
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "This draft changed; reload before making it available",
        "commercial_revision_conflict",
      );
    const pending = await req.scope
      .resolve<any>(Modules.ORDER)
      .listOrderChanges(
        { order_id: draftId, status: ["pending", "requested"] },
        { take: 1 },
      );
    if (pending.length)
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Save or cancel the native draft edit before making the offer available",
        "draft_edit_pending",
      );
    let [p] = await service(req.scope).listPropositions(
      { draft_order_id: draftId },
      { take: 1 },
    );
    if (p && p.company_id !== companyId) notFound();
    if (!p?.source_cart_id) assertQuoteInitiation(await getQuoteSettings(req.scope), "merchant");
    const existed = !!p;
    if (!p) {
      p = await service(req.scope).createPropositionWithFollowup({
        proposition: {
          company_id: companyId,
          customer_id: draft.customer_id ?? null,
          draft_order_id: draftId,
          status: "draft",
          origin: "merchant",
          intent: input.intent ?? "prepared_order",
          entry_mode: "direct",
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
      });
    }
    if (existed && p.status !== "published" && input.revision === undefined)
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Reload this offer and supply its expected revision",
        "commercial_revision_conflict",
      );
    if (input.revision !== undefined && input.revision !== p.revision)
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "This offer changed; reload before continuing",
        "commercial_revision_conflict",
      );
    if (p.status === "published") {
      if (
        input.expires_at !== undefined &&
        String(input.expires_at) !==
          String(p.expires_at ? new Date(p.expires_at).toISOString() : null)
      )
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          "Prepare a new revision to change an available offer",
        );
      return res.json({ proposition: await enrich(req, p) });
    }
    const scoped = Object.assign(Object.create(req), {
      params: {
        ...req.params,
        company_id: companyId,
        proposition_id: p.id,
      },
      body: {
        revision: p.revision,
        notify_email: input.notify_email,
        ...(input.message ? { message: input.message } : {}),
        ...(input.expires_at !== undefined
          ? { expires_at: input.expires_at }
          : {}),
      },
    }) as MedusaRequest;
    return publish(scoped, res);
  });
}
/** Resolve the exact revision displayed by the native draft publication action. */
export async function companyDraftProposal(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const draft = (await readCompanyDraft(req.scope, req.params.id)) as any;
  await assertSalesCompany(req.scope, draft.b2b_context.company_id);
  const [p] = await service(req.scope).listPropositions(
    { draft_order_id: draft.id },
    { take: 1 },
  );
  return res.json({ ...draftProposalObservation(draft, p), delivery: await deliveryCapabilities(req.scope) });
}

/** Merchant placement requires the exact published native document the user saw. */
export async function convertSalesProposal(req: MedusaRequest, res: MedusaResponse) {
  assertGlobalAdminContext(req);
  const input = parse(z.object({ revision: z.number().int().min(1), draft_version: z.number().int().min(1) }).strict(), req.body);
  const found = await globalProposition(req);
  return withPropositionLease(req.scope, `draft:${found.draft_order_id}`, () =>
    withPropositionLease(req.scope, found.id, async () => {
      const p = await globalProposition(req);
      assertRevision(p, input.revision);
      const native = await order(req.scope, p.draft_order_id);
      let intent = native.metadata?.[merchantPlacementKey] as MerchantPlacement | undefined;
      if (intent) {
        if (intent.actor_id !== actor(req) || intent.revision !== input.revision || intent.draft_version !== input.draft_version)
          throw new MedusaError(MedusaError.Types.CONFLICT, "Resume the original merchant placement");
      } else {
        if (p.status !== "published" || p.origin !== "merchant" || !p.published_snapshot)
          throw new MedusaError(MedusaError.Types.CONFLICT, "Only a published sales proposal can be converted");
        if (native.version !== input.draft_version)
          throw new MedusaError(MedusaError.Types.CONFLICT, "This native draft changed; reload before conversion", "commercial_revision_conflict");
        await assertCommercialDraftMutable(req.scope, p);
        await assertNoPendingNativeEdit(req.scope, p);
        assertQuoteOpen(p);
        if (deliveryDeferred(p)) assertDeferredMerchandise(p, await nativeNegotiatedDraft(req.scope, native.id));
        if (deliveryDeferred(p) && commercialSignature(native) !== commercialSignature(p.published_snapshot))
          assertCheckoutDelivery(p, await nativeNegotiatedDraft(req.scope, native.id), undefined, { requireReady: false });
        else if (commercialSignature(native) !== commercialSignature(p.published_snapshot))
          throw new MedusaError(MedusaError.Types.CONFLICT, "The published draft changed; publish a new revision");
        // Metadata is guarded by Core provenance on every public write surface.
        intent = { actor_id: actor(req), proposition_id: p.id, revision: p.revision, draft_version: input.draft_version, attempt: `merchant-proposal-${p.id}-${p.revision}`, signature: commercialSignature(native) };
        await req.scope.resolve<any>(Modules.ORDER).updateOrders([{ id: native.id, metadata: { ...native.metadata, [merchantPlacementKey]: intent } }]);
      }
      const proposition = await confirmMerchantProposition(req.scope, intent);
      return res.json({ proposition: await enrich(req, proposition), order: await order(req.scope, p.draft_order_id) });
    }),
  );
}
