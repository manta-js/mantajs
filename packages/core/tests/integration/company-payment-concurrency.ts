import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { ContainerRegistrationKeys, Modules, PaymentActions } from "@medusajs/framework/utils";
import { createPaymentCollectionForCartWorkflow, processPaymentWorkflow } from "@medusajs/medusa/core-flows";
import { readCompanyPaymentAuthorization } from "@mantajs/core/lib/company-payment-authorization";
import { createCompanyCartPaymentWorkflow } from "@mantajs/core/workflows";

/** Factory only. Two overlapping workflow calls in one Medusa process, using native locks and System. */
export default async function ({ container }: any) {
  assert(readFileSync("/proc/self/cgroup", "utf8").includes("factory-jobs.slice"));
  assert(!process.env.PAYMENT_BANK_SELECTION);
  assert(process.env.REDIS_URL, "Configure the generated backend's Redis locking provider");
  const receipt = process.env.PAYMENT_RESULT;
  assert(receipt && process.env.PAYMENT_DATABASE && process.env.PAYMENT_MARKER);
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const [marker] = (await db.raw("select current_database() as database, token from factory_payment_receipt")).rows;
  assert.equal(marker.database, process.env.PAYMENT_DATABASE);
  assert.equal(marker.token, process.env.PAYMENT_MARKER);
  const checks: string[] = [];
  const record = (name: string) => {
    checks.push(name);
    writeFileSync(receipt, JSON.stringify({ status: "in_progress", checks }, null, 2));
  };
  record("disposable_database_and_redis_configuration");

  const svc = container.resolve("b2b_core");
  const provider_id = "pp_system_default";
  const key = randomUUID();
  const [a, b] = await container.resolve(Modules.CUSTOMER).createCustomers([
    { email: `creator-${key}@example.test` },
    { email: `payer-${key}@example.test` },
  ]);
  const company = await svc.createCompanies({
    name: `Concurrency ${key}`, slug: `concurrency-${key}`, currency_code: "eur",
  });
  for (const customer of [a, b]) {
    await svc.createBuyers({ company_id: company.id, customer_id: customer.id, active: true, role: "admin" });
  }
  // The standalone payment fixture uses France on this same database.
  const region = await container.resolve(Modules.REGION).createRegions({
    name: `Concurrency ${key}`, currency_code: "eur", countries: ["be"],
  });
  await container.resolve(ContainerRegistrationKeys.LINK).create({
    [Modules.REGION]: { region_id: region.id },
    [Modules.PAYMENT]: { payment_provider_id: provider_id },
  });
  const cart = await container.resolve(Modules.CART).createCarts({
    region_id: region.id, currency_code: "eur", customer_id: a.id, email: a.email,
    shipping_address: { phone: "0102030405", country_code: "be" },
    items: [{ title: "Shared cart", quantity: 1, unit_price: 100, requires_shipping: false }],
  });
  const scope = { company_id: company.id, cart_id: cart.id };
  const creator = { ...scope, customer_id: a.id };
  const payer = { ...scope, customer_id: b.id };
  await svc.attachCartContext({ ...creator, origin: "store" });
  const { result: collection } = await createPaymentCollectionForCartWorkflow(container).run({
    input: { cart_id: cart.id },
  });
  const pay = async (actor: typeof payer) => {
    const { result } = await createCompanyCartPaymentWorkflow(container).run({
      input: { ...actor, provider_id },
    });
    return result;
  };
  const session = await pay(payer);
  assert(session.id);
  const assertSingleAttempt = async (state: "session_bound" | "committed") => {
    const attempts = await svc.listCheckoutAttempts({ cart_id: cart.id });
    assert.equal(attempts.length, 1);
    const [attempt] = attempts;
    assert.equal(attempt.actor_customer_id, b.id);
    assert.equal(attempt.company_id, company.id);
    assert.equal(attempt.state, state);
    assert.equal(attempt.payment_session_id, session.id);
    assert.equal(attempt.payment_collection_id, collection.id);
    const sessions = (await db.raw(
      "select id, provider_id from payment_session where payment_collection_id = ?", [collection.id],
    )).rows;
    assert.deepEqual(sessions, [{ id: session.id, provider_id }]);
    const history = await svc.listCartActivities({ ...scope, action: "payment_session_created" });
    assert.equal(history.length, 1);
    assert.equal(history[0].actor_type, "customer");
    assert.equal(history[0].actor_id, b.id);
    return attempt;
  };
  const initial = await assertSingleAttempt("session_bound");
  record("B_bound_one_system_session_and_one_cart_activity");

  // Wait for both requests, including compensation of the refused workflow.
  const [takeover, retry] = await Promise.allSettled([pay(creator), pay(payer)]);
  assert.equal(takeover.status, "rejected", "A must not inherit B's payment session");
  assert.equal(takeover.reason.type, "conflict");
  assert.equal(takeover.reason.code, "payment_actor_conflict");
  if (retry.status === "rejected") throw retry.reason;
  assert.equal(retry.value.id, session.id);
  assert.equal((await readCompanyPaymentAuthorization(container, creator)).resume_available, false);
  assert.equal((await readCompanyPaymentAuthorization(container, payer)).resume_available, true);
  record("concurrent_A_refused_and_B_resumed");

  // Check again after A has returned, regardless of which workflow obtained the lock first.
  assert.equal((await pay(payer)).id, session.id);
  const resumed = await assertSingleAttempt("session_bound");
  assert.equal(resumed.id, initial.id);
  assert.equal(resumed.snapshot_fingerprint, initial.snapshot_fingerprint);
  assert.deepEqual(resumed.receipts, initial.receipts);
  record("B_still_resumable_after_A_without_duplicate_activity");

  await processPaymentWorkflow(container).run({
    input: { action: PaymentActions.AUTHORIZED, data: { session_id: session.id, amount: 100 } },
  });
  const { data: links } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order_cart", fields: ["cart_id", "order_id"], filters: { cart_id: cart.id },
  });
  assert.equal(links.length, 1);
  const orderId = links[0].order_id;
  assert(orderId);
  const contexts = await svc.listOrderContexts({ order_id: orderId });
  assert.equal(contexts.length, 1);
  assert.equal(contexts[0].company_id, company.id);
  assert.equal(contexts[0].customer_id, a.id);
  assert.equal(contexts[0].placed_by_actor_type, "customer");
  assert.equal(contexts[0].placed_by_actor_id, b.id);
  const committed = await assertSingleAttempt("committed");
  assert.equal(committed.id, initial.id);
  assert.equal(committed.order_id, orderId);
  record("one_native_order_for_A_placed_by_B_and_one_committed_attempt");
  writeFileSync(receipt, JSON.stringify({
    status: "passed", checks, cart_id: cart.id, order_id: orderId, session_id: session.id,
    attempt_id: committed.id, creator_customer_id: a.id, payer_customer_id: b.id,
    limits: ["Concurrent workflow requests in one process, one native authorization callback, no external PSP or HTTP"],
  }, null, 2));
}
