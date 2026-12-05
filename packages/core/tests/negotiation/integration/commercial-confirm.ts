import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import {
  createOrderWorkflow,
  createProductsWorkflow,
  updateOrderTaxLinesWorkflow,
} from "@medusajs/medusa/core-flows";
// The built plugin, as the routes load it. Nothing is patched, no workflow ID is called.
const { confirmProposition } = require("@mantajs/core/negotiation");
const { confirm } = require("@mantajs/core/negotiation/lib/api");
const { withPropositionLease } = require("@mantajs/core/negotiation/lib/lease");
const { ifUncommitted } = require("@mantajs/core/negotiation/lib/confirmation");
// The route's own order read, so the published signature matches what confirm compares.
const { order } = require("@mantajs/core/negotiation/lib/context");
const { publicSnapshot, commercialSignature } = require(
  "@mantajs/core/negotiation/lib/policy",
);
const { prepareOrderSchedule, prepareInitialPayment } = require(
  "@b2b/company-payment-options/lib/order-schedule",
);

/** Native confirmation against real PostgreSQL: the façade and the store route run the real
 * workflow, the real convertDraftOrderWorkflow and the Medusa system payment provider
 * (pp_system_default, synthetic, no PSP). Synthetic data on a local disposable database
 * only. Run with `medusa exec` from the demo backend; nothing is mocked and nothing sent.
 * Not covered here: a PostgreSQL connection killed during a run (unit-tested only). */
export default async function ({ container }: any) {
  const dbUrl = new URL(process.env.DATABASE_URL!);
  assert.equal(dbUrl.hostname, "127.0.0.1");
  assert.equal(dbUrl.pathname, "/medusa_proposition_cart_transfer");
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const svc = container.resolve("b2b_proposition_management");
  const paymentOptions = container.resolve("b2b_company_payment_options");
  const payment = container.resolve(Modules.PAYMENT);
  const core = container.resolve("b2b_core");
  const checks: Record<string, unknown> = {};
  const run = Date.now().toString(36);
  const company = `cf_company_${run}`;
  const customer = `cf_customer_${run}`;
  const method = "synthetic_manual";
  const settle = (promise: Promise<any>) =>
    promise.then(
      (value: any) => ({ value }),
      (error: any) => ({ error }),
    );

  const [region] = await container.resolve(Modules.REGION).createRegions([
    { name: `Synthetic confirm ${run}`, currency_code: "eur", countries: [] },
  ]);
  const [channel] = await container
    .resolve(Modules.SALES_CHANNEL)
    .createSalesChannels([{ name: `Synthetic confirm ${run}` }]);
  const {
    result: [product],
  } = await createProductsWorkflow(container).run({
    input: {
      products: [
        {
          title: "Synthetic confirm widget",
          handle: `synthetic-confirm-${run}`,
          status: "published",
          sales_channels: [{ id: channel.id }],
          options: [{ title: "Size", values: ["One"] }],
          variants: [
            {
              title: "One",
              sku: `SYN-CONF-${run}`,
              manage_inventory: false,
              options: { Size: "One" },
              prices: [{ amount: 10, currency_code: "eur" }],
            },
          ],
        },
      ],
    },
  });
  const variant = product.variants[0];
  await db.raw("insert into b2b_company(id,name,slug) values (?,?,?)", [
    company,
    "Synthetic confirm",
    `synthetic-confirm-${run}`,
  ]);
  await db.raw("insert into customer(id,email) values (?,?)", [customer, `${run}@example.test`]);
  await db.raw("insert into b2b_buyer(id,company_id,customer_id,active) values (?,?,?,true)", [
    `cf_buyer_${run}`,
    company,
    customer,
  ]);
  // One immediate method on Medusa's built-in manual provider: the synthetic PSP.
  const methods = [
    { code: method, label: "Synthetic manual", provider_id: "pp_system_default", kind: "immediate" },
  ];
  await paymentOptions.createCompanyPaymentPolicies({ company_id: company, methods, version: 1 });
  await paymentOptions.createCompanyPaymentAgreements({
    company_id: company,
    version: 1,
    methods,
    granted_by: "synthetic-confirm",
  });
  const address = {
    first_name: "Ada",
    last_name: "Synthetic",
    address_1: "1 Synthetic Street",
    city: "Paris",
    postal_code: "75001",
    country_code: "fr",
  };

  // A published proposition on a native draft, its snapshot taken from the order itself.
  async function published(n: number) {
    const { result: draft } = await createOrderWorkflow(container).run({
      input: {
        is_draft_order: true,
        status: "draft",
        region_id: region.id,
        sales_channel_id: channel.id,
        customer_id: customer,
        email: `${run}@example.test`,
        currency_code: "eur",
        shipping_address: address,
        billing_address: address,
        items: [{ variant_id: variant.id, title: "Synthetic confirm widget", quantity: n, unit_price: 10 }],
        metadata: {
          b2b_context: { company_id: company, customer_id: customer },
          b2b_proposition: true,
        },
      } as any,
    });
    await updateOrderTaxLinesWorkflow(container).run({ input: { order_id: draft.id } });
    const p = await svc.createPropositionWithFollowup({
      proposition: {
        company_id: company,
        customer_id: customer,
        draft_order_id: draft.id,
        status: "draft",
        origin: "merchant",
        entry_mode: "direct",
        intent: "prepared_order",
        revision: 1,
        history: [],
      },
      actor: { type: "user", id: "cf_user" },
      message: null,
    });
    const native = await order(container, draft.id);
    const { proposition } = await svc.applyCommercialFact({
      id: p.id,
      company_id: company,
      update: {
        status: "published",
        published_snapshot: publicSnapshot(native),
        expires_at: new Date(Date.now() + 10 * 86_400_000),
      },
      expect: { revision: p.revision, status: "draft" },
      fact: "published",
      actor: { type: "user", id: "cf_user" },
    });
    return proposition;
  }
  // What the confirm route prepares before calling the façade.
  async function prepared(p: any, signature?: string, pay = true) {
    const native = await order(container, p.draft_order_id);
    const schedule = await prepareOrderSchedule(container, {
      company_id: company,
      method_code: method,
      total: Number(native.total),
      currency_code: native.currency_code,
      anchor: new Date().toISOString(),
      resource_id: p.draft_order_id,
    });
    const [binding] = await core.listOrderContexts({ order_id: p.draft_order_id });
    if (!binding)
      await core.attachOrderContext({
        order_id: p.draft_order_id,
        company_id: company,
        customer_id: customer,
        origin: "store",
        placed_by_actor_type: "customer",
        placed_by_actor_id: customer,
        snapshot_version: 1,
        snapshot: { company: { id: company }, proposition_id: p.id, revision: p.revision },
      });
    // After the commit the order is converted: no new session is opened for a retry.
    const initial = pay
      ? await prepareInitialPayment(container, p.draft_order_id, schedule, customer, {})
      : { payments: [] };
    return {
      proposition_id: p.id,
      order_id: p.draft_order_id,
      customer_id: customer,
      payment_code: method,
      revision: p.revision,
      attempt: randomUUID(),
      signature: signature ?? commercialSignature(p.published_snapshot),
      prepared: schedule,
      payments: initial.payments,
    };
  }
  const orderOf = (id: string) =>
    container.resolve(Modules.ORDER).retrieveOrder(id, { select: ["id", "is_draft_order", "status"] });
  const reload = async (id: string) => (await svc.listPropositions({ id }))[0];
  const paymentOf = async (sessionId: string) =>
    (await payment.retrievePaymentSession(sessionId, { relations: ["payment"] })).payment;
  const requests = (orderId: string) => paymentOptions.listPaymentRequests({ order_id: orderId });
  const schedules = (orderId: string) =>
    db
      .raw("select count(*) from b2b_order_payment_schedule where order_id = ? and deleted_at is null", [orderId])
      .then((r: any) => Number(r.rows[0].count))
;
  const leaseFree = async (id: string) =>
    db.transaction(async (trx: any) =>
      (
        await trx.raw("select pg_try_advisory_xact_lock(hashtextextended(?, 0)) as acquired", [
          `b2b-proposition-financial:${id}`,
        ])
      ).rows[0].acquired,
    );
  const journal = async (id: string) =>
    (await svc.listFollowupJournal({ id, company_id: company, offset: 0, limit: 200 }))[0].length;
  const events = async (id: string) =>
    (await svc.listCommercialEvents({ subject_type: "proposition", subject_id: id })).length;
  const route = async (p: any, body: any) => {
    let payload: any;
    const req: any = {
      scope: container,
      params: { company_id: company, proposition_id: p.id },
      auth_context: { actor_id: customer, actor_type: "customer" },
      body,
      method: "POST",
    };
    await confirm(req, { json: (v: any) => (payload = v), status: () => ({ json: (v: any) => (payload = v) }) });
    return payload;
  };

  // (a) Failure before the commit: the finish step refuses a stale signature after the
  // conversion, the schedule and the authorization. Everything is compensated: native
  // cancel restores the draft, payments and initial requests are canceled.
  const p1 = await published(2);
  const stale = await prepared(p1, "stale-signature");
  assert.ok(stale.payments.length > 0, "the failure case must exercise a real authorization");
  const failed: any = await settle(confirmProposition(container, stale));
  assert.ok(failed.error, "a stale signature must fail");
  assert.match(failed.error.message, /native order changed during confirmation/i);
  const restored = await orderOf(p1.draft_order_id);
  assert.equal(restored.is_draft_order, true);
  assert.equal(restored.status, "draft");
  for (const item of stale.payments) {
    // cancelInitialPayment removes the session/collection. Check retained payment rows
    // directly, including deleted rows: no uncanceled authorization may remain.
    const { rows } = await db.raw("select canceled_at from payment where payment_session_id = ?", [item.session.id]);
    assert.ok(rows.every((pay: any) => pay.canceled_at), "the attempt's payment is canceled or removed");
  }
  for (const r of await requests(p1.draft_order_id))
    if (stale.payments.some((i: any) => i.request.id === r.id)) assert.equal(r.status, "canceled");
  assert.equal((await reload(p1.id)).status, "published");
  assert.equal(await schedules(p1.draft_order_id), 0, "the failed attempt leaves no schedule");
  checks.failure_before_commit = {
    error: failed.error.code ?? failed.error.message,
    draft_restored: true,
    payments_canceled: stale.payments.length,
    schedule_rows: await schedules(p1.draft_order_id),
  };
  // (b) The lease is released after that error.
  assert.equal(await leaseFree(p1.id), true);
  checks.lease_released_after_error = true;

  // (c) While another holder keeps the PostgreSQL lease, the façade and the route fail at
  // once with proposition_busy, Redis lock or not; nothing is converted or paid.
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let entered!: () => void;
  const inside = new Promise<void>((r) => (entered = r));
  const holder = withPropositionLease(container, p1.id, async () => {
    entered();
    await gate;
  });
  await inside;
  const busyFacade: any = await settle(confirmProposition(container, await prepared(p1, undefined, false)));
  const busyRoute: any = await settle(route(p1, { revision: p1.revision, payment_code: method }));
  release();
  await holder;
  assert.equal(busyFacade.error?.code, "proposition_busy");
  assert.equal(busyRoute.error?.code, "proposition_busy");
  assert.equal((await orderOf(p1.draft_order_id)).is_draft_order, true);
  checks.concurrent_under_sql_exclusion = { facade: busyFacade.error.code, route: busyRoute.error.code };

  // (d) Success through the real store route.
  const ok = await route(p1, { revision: p1.revision, payment_code: method });
  assert.equal(ok.proposition.status, "confirmed");
  const confirmed = await reload(p1.id);
  const commit = [...confirmed.history].reverse().find((h: any) => h.action === "confirmed");
  assert.equal((await orderOf(p1.draft_order_id)).is_draft_order, false);
  for (const id of commit.sessions) {
    const pay = await paymentOf(id);
    assert.ok(pay && !pay.canceled_at, "the committed payment must still exist and stay uncanceled");
  }
  checks.success = { status: confirmed.status, sessions: commit.sessions.length };

  // (e) Follow-up and note written after the commit.
  await svc.changeFollowup({
    id: p1.id,
    company_id: company,
    change: { expected_version: confirmed.follow_up_version, assignee_user_id: "cf_user_2" },
    actor: { type: "user", id: "cf_user" },
  });
  await svc.addInternalNote({
    id: p1.id,
    company_id: company,
    author_user_id: "cf_user",
    text: "Synthetic note after confirmation",
  });
  const after = { row: await reload(p1.id), journal: await journal(p1.id), events: await events(p1.id) };

  // (f) Lost response after the commit: the same attempt retried returns the committed
  // proposition; a new attempt is refused. Neither compensates the committed order.
  const replay = {
    ...(await prepared(p1, undefined, false)),
    attempt: commit.attempt,
    payments: commit.sessions.map((id: string, i: number) => ({
      session: { id },
      request: { id: commit.requests[i] },
    })),
  };
  const replayed: any = await confirmProposition(container, replay);
  assert.equal(replayed.id, p1.id);
  assert.equal(replayed.status, "confirmed");
  const second: any = await settle(confirmProposition(container, await prepared(p1, undefined, false)));
  assert.ok(second.error, "a new attempt after the commit is refused");
  const kept = await reload(p1.id);
  assert.equal(kept.status, "confirmed");
  assert.equal(new Date(kept.confirmed_at).getTime(), new Date(confirmed.confirmed_at).getTime());
  assert.equal(kept.follow_up_version, after.row.follow_up_version);
  assert.equal(kept.assignee_user_id, "cf_user_2");
  assert.equal(await journal(p1.id), after.journal);
  assert.equal(await events(p1.id), after.events);
  assert.equal((await orderOf(p1.draft_order_id)).is_draft_order, false);
  for (const id of commit.sessions) {
    const pay = await paymentOf(id);
    assert.ok(pay && !pay.canceled_at, "the committed payment must still exist and stay uncanceled");
  }
  assert.equal(await leaseFree(p1.id), true);
  checks.after_commit = {
    replay_returns_commit: true,
    new_attempt: second.error.code ?? second.error.message,
    confirmed_at_kept: true,
    followup_and_note_kept: { journal: after.journal, events: after.events },
  };

  // (g) A run that does not come through the façade stops before any effect.
  const p2 = await published(1);
  const outside: any = await settle(
    ifUncommitted(container, { proposition_id: p2.id, order_id: p2.draft_order_id }, async () => undefined),
  );
  assert.equal(outside.error?.code, "proposition_lease_required");
  checks.outside_lease = outside.error.code;

  const receipt = process.env.COMMERCIAL_CONFIRM_RECEIPT;
  if (receipt) writeFileSync(receipt, JSON.stringify({ run, checks }, null, 2) + "\n");
  console.log(JSON.stringify({ run, checks }, null, 2));
}
