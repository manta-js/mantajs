import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { Modules } from "@medusajs/framework/utils";
import {
  beginDraftOrderEditWorkflow,
  addDraftOrderShippingMethodsWorkflow,
  confirmDraftOrderEditWorkflow,
} from "@medusajs/medusa/core-flows";
const {
  medusaTransferPorts,
} = require("@mantajs/core/negotiation/lib/cart-transfer");
const { createDraft } = require("@mantajs/core/negotiation/lib/commerce");

/** Real native create/edit workflows and Order/User services on a disposable DB.
 * Run after the synthetic suite seed with medusa exec; no mocked service or User. */
export default async function ({ container }: any) {
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/medusa_rfq_native_actor");
  const fixture = JSON.parse(readFileSync(".demo.json", "utf8"));
  const orders = container.resolve(Modules.ORDER);
  const users = container.resolve(Modules.USER);
  const core = container.resolve("b2b_core");
  const observations: any[] = [];
  for (const path of ["customer-rfq", "merchant", "customer-transfer"]) {
    const origin = path === "merchant" ? "admin" : "store";
    const actor = origin === "store" ? fixture.alice.id : fixture.merchant.id;
    const input = {
      origin,
      customer_id: fixture.alice.id,
      email: fixture.alice.email,
      region_id: fixture.region_id,
      sales_channel_id: fixture.sales_channel_id,
      shipping_option_id: fixture.shipping_option_id,
      items: [{ variant_id: fixture.variant_id, quantity: 1, unit_price: 10 }],
    };
    const draft =
      path === "customer-transfer"
        ? await medusaTransferPorts(container).drafts.create(
            {
              id: "bctr_actor_regression_" + Date.now(),
              company_id: fixture.company_ids.A,
              customer_id: fixture.alice.id,
              actor_type: "customer",
              actor_id: actor,
              snapshot: input,
            },
            "order_actor_regression_" + Date.now(),
          )
        : await createDraft(container, fixture.company_ids.A, input, actor);
    const changes = await orders.listOrderChanges({ order_id: draft.id });
    const confirmed = changes.filter(
      (change: any) => change.status === "confirmed",
    );
    assert.ok(
      confirmed.length,
      "Shipping edit really ran through native confirmation",
    );
    for (const change of confirmed) {
      // Native Items editor expands confirmed_by as User; a Customer breaks this read.
      if (change.confirmed_by) await users.retrieveUser(change.confirmed_by);
      assert.equal(
        change.confirmed_by ?? null,
        origin === "store" ? null : actor,
      );
    }
    const [binding] = await core.listOrderContexts({ order_id: draft.id });
    assert.equal(binding.customer_id, fixture.alice.id);
    assert.equal(
      binding.placed_by_actor_type,
      origin === "store" ? "customer" : "user",
    );
    assert.equal(binding.placed_by_actor_id, actor);
    observations.push({
      path,
      origin,
      draft_id: draft.id,
      confirmed_by: confirmed.map((change: any) => change.confirmed_by),
      customer_id: binding.customer_id,
      actor_type: binding.placed_by_actor_type,
    });
  }
  // Historical bad binaries committed a Customer in this native User field.
  // Reproduce that persisted shape through native workflows, then qualify a bounded
  // correction through the public Order module without touching provenance or lines.
  const historical = await createDraft(
    container,
    fixture.company_ids.A,
    {
      origin: "store",
      customer_id: fixture.alice.id,
      email: fixture.alice.email,
      region_id: fixture.region_id,
      sales_channel_id: fixture.sales_channel_id,
      items: [{ variant_id: fixture.variant_id, quantity: 1, unit_price: 10 }],
    },
    fixture.alice.id,
  );
  await beginDraftOrderEditWorkflow(container).run({
    input: { order_id: historical.id },
  });
  await addDraftOrderShippingMethodsWorkflow(container).run({
    input: {
      order_id: historical.id,
      shipping_option_id: fixture.shipping_option_id,
    },
  });
  await confirmDraftOrderEditWorkflow(container).run({
    input: { order_id: historical.id, confirmed_by: fixture.alice.id },
  });
  const [bad] = (
    await orders.listOrderChanges({ order_id: historical.id })
  ).filter((change: any) => change.confirmed_by === fixture.alice.id);
  assert.ok(bad);
  await assert.rejects(
    users.retrieveUser(bad.confirmed_by),
    /User with id:?.*not found/,
  );
  const beforeOrder = await orders.retrieveOrder(historical.id, {
    relations: ["items", "shipping_methods"],
  });
  const beforeContext = await core.listOrderContexts({
    order_id: historical.id,
  });
  const beforeChanges = await orders.listOrderChanges({
    order_id: historical.id,
  });
  await orders.updateOrderChanges({ id: bad.id, confirmed_by: null });
  const repaired = await orders.retrieveOrderChange(bad.id);
  assert.equal(repaired.confirmed_by, null);
  const afterChanges = await orders.listOrderChanges({
    order_id: historical.id,
  });
  const withoutAuditTimestamps = (rows: any[]) =>
    rows.map(({ updated_at, ...row }) => row);
  assert.deepEqual(
    withoutAuditTimestamps(afterChanges),
    withoutAuditTimestamps(
      beforeChanges.map((change: any) =>
        change.id === bad.id ? { ...change, confirmed_by: null } : change,
      ),
    ),
  );
  assert.deepEqual(
    await orders.retrieveOrder(historical.id, {
      relations: ["items", "shipping_methods"],
    }),
    beforeOrder,
  );
  assert.deepEqual(
    await core.listOrderContexts({ order_id: historical.id }),
    beforeContext,
  );
  observations.push({
    path: "historical-native-module-repair",
    order_id: historical.id,
    change_id: bad.id,
    cleared_customer_id: fixture.alice.id,
    confirmed_by: repaired.confirmed_by,
    native_order_and_context_unchanged: true,
  });
  writeFileSync(
    process.env.RFQ_ACTOR_RECEIPT!,
    JSON.stringify({ status: "passed", observations }, null, 2),
  );
}
