import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import {
  completeCartWorkflow,
  createPaymentSessionsWorkflow,
} from "@medusajs/medusa/core-flows";
const {
  holdCompanyCart,
  createCompanyPaymentCollectionWorkflow,
  completeCompanyCartWorkflow,
} = require("@mantajs/core/workflows");

/** Real PostgreSQL + Redis provider. Only a local disposable fixture is allowed.
 * Gates pause AFTER the real provider acquired its lock; no fake lock is substituted. */
export default async function ({ container }: any) {
  const dbUrl = new URL(process.env.DATABASE_URL!);
  assert.equal(dbUrl.hostname, "127.0.0.1");
  assert.equal(dbUrl.pathname, "/medusa_core_cart_hold");
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const locking = container.resolve(Modules.LOCKING);
  const core = container.resolve("b2b_core");
  await db.raw(
    "insert into b2b_company(id,name,slug) values ('race_company','Synthetic race','synthetic-race')",
  );
  await db.raw(
    "insert into customer(id,email) values ('race_customer','race@example.test')",
  );
  await db.raw(
    "insert into b2b_buyer(id,company_id,customer_id,active) values ('race_buyer','race_company','race_customer',true)",
  );
  async function fixture() {
    const cart = await container.resolve(Modules.CART).createCarts({
      currency_code: "eur",
      customer_id: "race_customer",
      email: "race@example.test",
      shipping_address: {
        country_code: "fr",
        phone: "0100000000",
        address_1: "1 Synthetic Street",
        city: "Paris",
        postal_code: "75001",
      },
      metadata: { b2b_context: { company_id: "race_company" } },
      items: [
        {
          title: "Synthetic service",
          quantity: 1,
          unit_price: 10,
          requires_shipping: false,
        },
      ],
    });
    await db.raw(
      "insert into b2b_cart_context(id,cart_id,company_id,customer_id,origin) values (?,?,'race_company','race_customer','store')",
      ["ctx_" + cart.id, cart.id],
    );
    const { result: collection } = await createCompanyPaymentCollectionWorkflow(
      container,
    ).run({
      input: {
        company_id: "race_company",
        customer_id: "race_customer",
        cart_id: cart.id,
      },
    });
    await createPaymentSessionsWorkflow(container).run({
      input: {
        payment_collection_id: collection,
        provider_id: "pp_system_default",
      },
    });
    return cart;
  }
  const hold = (cartId: string, ref: string) =>
    holdCompanyCart(container, {
      cart_id: cartId,
      company_id: "race_company",
      holder_module: "race_test",
      holder_ref: ref,
      actor: { type: "customer", id: "race_customer" },
    });
  const link = async (cartId: string) =>
    (
      await db.raw(
        "select order_id from order_cart where cart_id=? and deleted_at is null",
        [cartId],
      )
    ).rows;
  const checks: Record<string, unknown> = {};

  // Hold wins. A checkout launched while the raw Redis lock is held must observe
  // the committed hold once it gets the lock, before creating an order/payment.
  const held = await fixture();
  await locking.acquire(held.id, { ownerId: "hold_gate", expire: 120 });
  const rejectedCheckout = completeCartWorkflow(container).run({
    input: { id: held.id },
  });
  // Attach a rejection handler immediately so an early failure is never unhandled.
  const checkoutOutcome = rejectedCheckout.then(
    (value: any) => ({ value }),
    (error: any) => ({ error }),
  );
  await hold(held.id, "hold_wins");
  await core.commitHold({
    cart_id: held.id,
    holder_module: "race_test",
    holder_ref: "hold_wins",
  });
  await locking.release(held.id, { ownerId: "hold_gate" });
  const refused: any = await checkoutOutcome;
  assert.equal(refused.error?.code, "cart_transferred");
  assert.equal((await link(held.id)).length, 0);
  checks.hold_wins = { checkout_error: refused.error.code, orders: 0 };

  // Checkout wins. Observe and pause the *real* provider after acquire, then queue
  // the hold behind it. Native checkout must create one order; the hold then sees
  // the completed Cart and cannot freeze it.
  const bought = await fixture();
  let acquired!: () => void, proceed!: () => void;
  const acquiredGate = new Promise<void>((resolve) => {
    acquired = resolve;
  });
  const proceedGate = new Promise<void>((resolve) => {
    proceed = resolve;
  });
  const originalAcquire = locking.acquire;
  let paused = false;
  locking.acquire = async function (keys: any, ...args: any[]) {
    const result = await originalAcquire.call(this, keys, ...args);
    if (
      !paused &&
      (keys === bought.id || (Array.isArray(keys) && keys.includes(bought.id)))
    ) {
      paused = true;
      acquired();
      await proceedGate;
    }
    return result;
  };
  let checkout: any;
  try {
    const completing = completeCompanyCartWorkflow(container).run({
      input: {
        company_id: "race_company",
        customer_id: "race_customer",
        cart_id: bought.id,
      },
    });
    const result = completing.then(
      (value: any) => ({ value }),
      (error: any) => ({ error }),
    );
    await Promise.race([
      acquiredGate,
      result.then(() => {
        throw Error("Checkout ended before acquiring Cart lock");
      }),
    ]);
    const attemptingHold = locking.execute(
      bought.id,
      () => hold(bought.id, "checkout_wins"),
      { timeout: 30, expire: 120 },
    );
    const rejectedHold = attemptingHold.then(
      (value: any) => ({ value }),
      (error: any) => ({ error }),
    );
    proceed();
    checkout = await result;
    assert.ok(!checkout.error, JSON.stringify(checkout.error));
    const refusal: any = await rejectedHold;
    assert.equal(refusal.error?.code, "cart_completed");
    assert.equal((await link(bought.id)).length, 1);
    assert.equal((await core.getPurchaseState(bought.id)).state, "open");
    checks.checkout_wins = { hold_error: refusal.error.code, orders: 1 };
  } finally {
    proceed();
    locking.acquire = originalAcquire;
  }
  if (process.env.CART_HOLD_RECEIPT)
    writeFileSync(
      process.env.CART_HOLD_RECEIPT,
      JSON.stringify(
        {
          kind: "native refusal and Core Company checkout, PostgreSQL and Redis locks; one Medusa process",
          checks,
        },
        null,
        2,
      ),
    );
}
