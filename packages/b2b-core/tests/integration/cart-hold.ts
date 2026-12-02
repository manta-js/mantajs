import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
// The consumer's loaded build, so workflow IDs are registered once.
const {
  createCompanyPaymentCollectionWorkflow,
  deleteCompanyCartItemsWorkflow,
  updateCompanyCartTaxesWorkflow,
} = require("@mantajs/core/workflows");

/** T1 CartHold against the real module service and a disposable PostgreSQL.
 * Execution receipts live in the lot; never point this script at a business database. */
export default async function ({ container }: any) {
  const target = new URL(process.env.DATABASE_URL!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.match(target.pathname, /^\/medusa_core_/);
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION),
    svc = container.resolve("b2b_core");
  await db.raw(
    `insert into b2b_company(id,name,slug) values ('ch_company','Hold company','ch-company')`,
  );
  await db.raw(
    `insert into b2b_cart_context(id,cart_id,company_id,customer_id,origin) values ('ch_ctx','ch_cart','ch_company','ch_customer','store')`,
  );
  const holder = (ref: string) => ({
    cart_id: "ch_cart",
    company_id: "ch_company",
    holder_module: "proposition",
    holder_ref: ref,
  });
  const rows = async () =>
    (
      await db.raw(
        `select id,state,holder_ref from b2b_cart_hold where cart_id='ch_cart' and deleted_at is null`,
      )
    ).rows;
  const checks: Record<string, unknown> = {};

  // Concurrent holds: the advisory lock serialises them, so the loser sees the pending
  // hold and gets 409 cart_held instead of a unique violation.
  const raced = await Promise.allSettled([
    svc.holdCart(holder("race_1")),
    svc.holdCart(holder("race_2")),
  ]);
  const losers = raced.filter((r) => r.status === "rejected") as any[];
  assert.equal(losers.length, 1);
  assert.equal(losers[0].reason.type, MedusaError.Types.CONFLICT);
  assert.equal(losers[0].reason.code, "cart_held");
  assert.equal((await rows()).length, 1);
  const winner = (await rows())[0].holder_ref;
  checks.race = { winner, loser: losers[0].reason.code };

  // Durable uniqueness, independent of the service.
  await assert.rejects(
    db.raw(
      `insert into b2b_cart_hold(id,cart_id,company_id,holder_module,holder_ref,state,held_at) values ('ch_dup','ch_cart','ch_company','proposition','dup','pending',now())`,
    ),
    (error: any) => error.code === "23505",
  );

  // Release, then takeover of the same row by a new holder.
  await svc.releaseHold(holder(winner));
  assert.equal((await svc.getPurchaseState("ch_cart")).state, "open");
  const taken = await svc.holdCart(holder("next"));
  assert.equal(taken.created, true);
  assert.equal((await rows()).length, 1);

  // Commit is terminal and persisted.
  await svc.commitHold(holder("next"));
  await assert.rejects(svc.releaseHold(holder("next")), {
    code: "cart_transferred",
  });
  await assert.rejects(svc.holdCart(holder("late")), {
    code: "cart_transferred",
  });
  assert.deepEqual(
    (await rows()).map((r: any) => [r.state, r.holder_ref]),
    [["committed", "next"]],
  );
  checks.final = await svc.getPurchaseState("ch_cart");

  // Locked Core wrappers on a real Cart, the real workflow engine and locking module.
  // Synthetic identity fixture; customer creation and the search index lifecycle are
  // outside this CartHold integration scenario.
  const customer = { id: "ch_customer_wrapped" };
  await db.raw(`insert into customer(id,email) values (?,?)`, [
    customer.id,
    "ch-buyer@example.test",
  ]);
  const cart = await container.resolve(Modules.CART).createCarts({
    currency_code: "eur",
    metadata: { b2b_context: { company_id: "ch_company" } },
  });
  await db.raw(
    `insert into b2b_buyer(id,company_id,customer_id,active) values ('ch_buyer','ch_company',?,true)`,
    [customer.id],
  );
  await db.raw(
    `insert into b2b_cart_context(id,cart_id,company_id,customer_id,origin) values ('ch_ctx_w',?,'ch_company',?,'store')`,
    [cart.id, customer.id],
  );
  const input = {
    company_id: "ch_company",
    cart_id: cart.id,
    customer_id: customer.id,
  };
  const locking = container.resolve(Modules.LOCKING);
  const lockIsFree = async () => {
    // Medusa acquire resolves void; a rejection, rather than a boolean, signals failure.
    await locking.acquire(cart.id, { ownerId: "ch_probe", expire: 1 });
    await locking.release(cart.id, { ownerId: "ch_probe" });
  };

  // Open Cart: the collection is created once, then returned under the same lock.
  const first = await createCompanyPaymentCollectionWorkflow(container).run({
    input,
  });
  const second = await createCompanyPaymentCollectionWorkflow(container).run({
    input,
  });
  assert.ok(first.result);
  assert.equal(second.result, first.result);
  await lockIsFree();

  // Another owner holds cart_id: the wrapper times out before any check or write.
  await locking.acquire(cart.id, { ownerId: "ch_other", expire: 10 });
  await assert.rejects(
    updateCompanyCartTaxesWorkflow(container).run({ input }),
  );
  await locking.release(cart.id, { ownerId: "ch_other" });

  // Held Cart: refused under the lock, then the failure releases it.
  await svc.holdCart({
    cart_id: cart.id,
    company_id: "ch_company",
    holder_module: "proposition",
    holder_ref: "wrapped",
  });
  for (const run of [
    () => updateCompanyCartTaxesWorkflow(container).run({ input }),
    () => createCompanyPaymentCollectionWorkflow(container).run({ input }),
    () =>
      deleteCompanyCartItemsWorkflow(container).run({
        input: { ...input, ids: [] },
      }),
  ])
    await assert.rejects(run(), (error: any) => {
      // Workflow errors are serialized plain objects, not Error instances.
      assert.equal(error.code, "cart_held");
      assert.equal(error.type, MedusaError.Types.CONFLICT);
      return true;
    });
  await lockIsFree();
  checks.wrappers = {
    collection_replayed: second.result === first.result,
    held_refused: true,
    lock_released_after_failure: true,
  };

  if (process.env.CART_HOLD_RECEIPT)
    writeFileSync(
      process.env.CART_HOLD_RECEIPT,
      JSON.stringify(
        {
          candidate: process.env.SOURCE_SHA ?? "local-candidate",
          kind: "real b2b_core service, Core cart wrappers and workflow engine with fresh PostgreSQL; no HTTP",
          checks,
        },
        null,
        2,
      ),
    );
}
