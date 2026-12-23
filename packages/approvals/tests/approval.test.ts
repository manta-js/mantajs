import { test } from "node:test";
import assert from "node:assert/strict";
import {
  approvalCommandError,
  preparePlacement,
  completePlacement,
  compensatePlacement,
  requestApproval,
  decideApproval,
  periodOf,
  amount,
  canPlace,
} from "../src/lib/flow";
import type {
  ApprovalPort,
  Policy,
  Budget,
  Reservation,
  Approval,
  Outbox,
  Placement,
} from "../src/lib/types";
function harness(limit = "0") {
  let seq = 0;
  let budget: Budget = {
    id: "budget",
    company_id: "A",
    buyer_id: "buyer",
    currency_code: "eur",
    period: "2026-12-01T00:00:00.000Z",
    reserved: "0",
    committed: "0",
  };
  const policy: Policy = {
    id: "policy",
    company_id: "A",
    buyer_id: "buyer",
    currency_code: "eur",
    limit,
    mode: limit === "0" ? "always" : "monthly",
    version: 1,
  };
  const reservations = new Map<string, Reservation>();
  const approvals = new Map<string, Approval>();
  const events = new Map<string, Outbox>();
  const port: ApprovalPort = {
    policy: async () => ({ ...policy }),
    budget: async () => ({ ...budget }),
    saveBudget: async (v) => {
      budget = { ...v };
    },
    reservation: async (key) =>
      [...reservations.values()].find((x) => x.idempotency_key === key),
    reservationById: async (id) => reservations.get(id),
    reservationForSnapshot: async (hash) =>
      [...reservations.values()].find(
        (x) => x.snapshot_hash === hash && x.status !== "released",
      ),
    saveReservation: async (v) => {
      reservations.set(v.id, { ...v });
    },
    approval: async (id) => approvals.get(id),
    cartApproval: async (cart) =>
      [...approvals.values()].find(
        (x) =>
          x.cart_id === cart &&
          ["pending", "approved"].includes(x.status) &&
          !x.consumed_order_id,
      ),
    saveApproval: async (v) => {
      approvals.set(v.id, { ...v });
    },
    outbox: async (v) => {
      events.set(v.id, { ...v });
    },
    id: () => `id${++seq}`,
  };
  return {
    port,
    policy,
    reservations,
    approvals,
    events,
    budget: () => budget,
  };
}
const input: Placement = {
  company_id: "A",
  buyer_id: "buyer",
  customer_id: "customer",
  role: "member",
  cart_id: "cart",
  currency_code: "eur",
  amount: "10",
  snapshot: { items: [{ id: "item", quantity: 1 }], total: "10" },
  snapshot_hash: "hash1",
  idempotency_key: "place1",
};
test("zero autonomy requires approval while Admin buys directly", async () => {
  const h = harness();
  await assert.rejects(preparePlacement(h.port, input));
  assert.equal(
    await preparePlacement(h.port, { ...input, role: "admin" }),
    null,
  );
});
test("monthly quota includes held amounts and exact decimals", async () => {
  const h = harness("10.01");
  await preparePlacement(h.port, { ...input, amount: "10.01" });
  assert.equal(h.budget().reserved, "10.01");
  await assert.rejects(
    preparePlacement(h.port, {
      ...input,
      idempotency_key: "place2",
      amount: "0.01",
    }),
  );
});
test("same Customer in another Company cannot reuse budget", async () => {
  const h = harness("100");
  await assert.rejects(preparePlacement(h.port, { ...input, company_id: "B" }));
});
test("same key replays once and changed snapshot cannot reuse reservation", async () => {
  const h = harness("20");
  const r = await preparePlacement(h.port, input);
  assert.deepEqual(await preparePlacement(h.port, input), r);
  assert.equal(h.budget().reserved, "10");
  await assert.rejects(
    preparePlacement(h.port, { ...input, snapshot_hash: "changed" }),
  );
});
test("commit is idempotent and binds one order", async () => {
  const h = harness("20");
  const r = (await preparePlacement(h.port, input))!;
  await completePlacement(h.port, r, "order1");
  await completePlacement(h.port, r, "order1");
  assert.equal(h.budget().committed, "10");
  assert.equal(h.budget().reserved, "0");
  await assert.rejects(completePlacement(h.port, r, "order2"));
});
test("compensation releases only its generation and retry reserves again", async () => {
  const h = harness("20");
  const r = (await preparePlacement(h.port, input))!;
  await compensatePlacement(h.port, r);
  assert.equal(h.budget().reserved, "0");
  const next = (await preparePlacement(h.port, input))!;
  assert.notEqual(next.generation, r.generation);
  await compensatePlacement(h.port, r);
  assert.equal(h.budget().reserved, "10");
});
test("request grants no access before distinct Company Admin decision", async () => {
  const h = harness();
  const request = await requestApproval(h.port, input);
  assert.equal(request.status, "pending");
  await assert.rejects(
    preparePlacement(h.port, {
      ...input,
      executor: admin,
      approval_id: request.id,
    }),
  );
  await assert.rejects(
    decideApproval(h.port, {
      id: request.id,
      actor: {
        company_id: "A",
        buyer_id: "buyer",
        customer_id: "customer",
        role: "admin",
      },
      status: "approved",
    }),
  );
  await assert.rejects(
    decideApproval(h.port, {
      id: request.id,
      actor: {
        company_id: "B",
        buyer_id: "admin",
        customer_id: "other",
        role: "admin",
      },
      status: "approved",
    }),
  );
});
test("approved request exceeds quota only once for exact candidate", async () => {
  const h = harness();
  const request = await requestApproval(h.port, input);
  await decideApproval(h.port, {
    id: request.id,
    actor: {
      company_id: "A",
      buyer_id: "admin",
      customer_id: "other",
      role: "admin",
    },
    status: "approved",
  });
  const r = (await preparePlacement(h.port, {
    ...input,
    executor: admin,
    approval_id: request.id,
  }))!;
  await assert.rejects(
    preparePlacement(h.port, {
      ...input,
      idempotency_key: "place2",
      executor: admin,
      approval_id: request.id,
    }),
  );
  await completePlacement(h.port, r, "order1");
  assert.equal(h.approvals.get(request.id)?.consumed_order_id, "order1");
});
test("approval cannot survive policy version or cart snapshot changes", async () => {
  const h = harness();
  const r = await requestApproval(h.port, input);
  await decideApproval(h.port, {
    id: r.id,
    actor: {
      company_id: "A",
      buyer_id: "admin",
      customer_id: "other",
      role: "admin",
    },
    status: "approved",
  });
  h.policy.version = 2;
  await assert.rejects(
    preparePlacement(h.port, { ...input, executor: admin, approval_id: r.id }),
  );
});
test("outbox decision replays do not create duplicate events", async () => {
  const h = harness();
  const r = await requestApproval(h.port, input);
  const decision = {
    id: r.id,
    actor: {
      company_id: "A",
      buyer_id: "admin",
      customer_id: "other",
      role: "admin" as const,
    },
    status: "approved" as const,
  };
  await decideApproval(h.port, decision);
  await decideApproval(h.port, decision);
  assert.equal(h.events.size, 2);
});
test("UTC calendar month and exact amount parser", () => {
  assert.equal(
    periodOf(new Date("2026-12-31T23:59:59-02:00")),
    "2027-01-01T00:00:00.000Z",
  );
  assert.equal(amount("0.01"), 10000000000n);
  for (const v of ["-1", "NaN", "1e3", "0.0000000000001"])
    assert.throws(() => amount(v));
});

test("Member cannot decide another request, rejection never authorizes checkout", async () => {
  const h = harness();
  const r = await requestApproval(h.port, input);
  await assert.rejects(
    decideApproval(h.port, {
      id: r.id,
      actor: {
        company_id: "A",
        buyer_id: "other",
        customer_id: "other",
        role: "member",
      },
      status: "approved",
    }),
  );
  await decideApproval(h.port, {
    id: r.id,
    actor: {
      company_id: "A",
      buyer_id: "admin",
      customer_id: "admin",
      role: "admin",
    },
    status: "rejected",
  });
  await assert.rejects(
    preparePlacement(h.port, { ...input, executor: admin, approval_id: r.id }),
  );
});
test("pending locks checkout even when quota subsequently increases", async () => {
  const h = harness();
  await requestApproval(h.port, input);
  h.policy.limit = "100";
  await assert.rejects(preparePlacement(h.port, input));
});
test("always requires approval for a zero total", async () => {
  const h = harness();
  await assert.rejects(preparePlacement(h.port, { ...input, amount: "0" }));
});
test("approval is bound to requester, currency, amount and cart", async () => {
  const h = harness();
  const r = await requestApproval(h.port, input);
  await decideApproval(h.port, {
    id: r.id,
    actor: {
      company_id: "A",
      buyer_id: "admin",
      customer_id: "other",
      role: "admin",
    },
    status: "approved",
  });
  for (const changed of [
    { cart_id: "other" },
    { amount: "11" },
    { customer_id: "other" },
    { currency_code: "usd" },
  ])
    await assert.rejects(
      preparePlacement(h.port, {
        ...input,
        ...changed,
        executor: admin,
        approval_id: r.id,
      }),
    );
});

test("read-only Member preflight admits recovery of its already held exact candidate", async () => {
  const h = harness("10");
  await preparePlacement(h.port, input);
  assert.equal(
    await canPlace(h.port, { ...input, idempotency_key: "native-recovery" }),
    true,
  );
  assert.equal(h.budget().reserved, "10");
  assert.equal(
    await canPlace(h.port, {
      ...input,
      snapshot_hash: "changed",
      idempotency_key: "other",
    }),
    false,
  );
});
const admin = {
  company_id: "A",
  buyer_id: "admin",
  customer_id: "other",
  role: "admin",
} as const;
test("unlimited still records spend, even before assigning a monthly budget", async () => {
  const h = harness();
  h.policy.mode = "unlimited";
  const receipt = (await preparePlacement(h.port, input))!;
  await completePlacement(h.port, receipt, "order1");
  assert.equal(h.budget().committed, "10");
  h.policy.mode = "monthly";
  h.policy.limit = "15";
  assert.equal(
    await canPlace(h.port, {
      ...input,
      idempotency_key: "two",
      snapshot_hash: "other",
    }),
    false,
  );
});
test("per order cap applies independently, exact amount is allowed, overage requires approval", async () => {
  const h = harness("300");
  h.policy.mode = "per_order";
  for (const suffix of ["1", "2"]) {
    const r = (await preparePlacement(h.port, {
      ...input,
      cart_id: "cart" + suffix,
      amount: "300",
      snapshot_hash: suffix,
      idempotency_key: suffix,
    }))!;
    await completePlacement(h.port, r, "order" + suffix);
  }
  assert.equal(h.budget().committed, "600");
  await assert.rejects(
    preparePlacement(h.port, { ...input, amount: "300.01" }),
  );
});
test("APP-B8-01 monthly cap and admin handover", async () => {
  const h = harness("500");
  const r = (await preparePlacement(h.port, { ...input, amount: "300" }))!;
  await completePlacement(h.port, r, "first");
  const next = {
    ...input,
    amount: "300",
    cart_id: "next",
    snapshot_hash: "next",
    idempotency_key: "next",
  };
  assert.equal(await canPlace(h.port, next), false);
  const a = await requestApproval(h.port, next);
  await decideApproval(h.port, { id: a.id, status: "approved", actor: admin });
  const approved = { ...next, approval_id: a.id };
  for (const executor of [
    undefined,
    { ...admin, company_id: "other" },
    { ...input, buyer_id: "another" },
  ]) {
    await assert.rejects(preparePlacement(h.port, { ...approved, executor }));
  }
  const receipt = (await preparePlacement(h.port, {
    ...approved,
    executor: admin,
  }))!;
  assert.equal(await canPlace(h.port, approved), false);
  await assert.rejects(preparePlacement(h.port, approved));
  await completePlacement(h.port, receipt, "second");
  assert.equal(h.budget().committed, "600");
});
test("a monetary policy cannot be bypassed by switching currency", async () => {
  const h = harness("300");
  h.policy.currency_code = "usd";
  for (const mode of ["monthly", "per_order"] as const) {
    h.policy.mode = mode;
    assert.equal(await canPlace(h.port, input), false);
    await assert.rejects(preparePlacement(h.port, input));
  }
  h.policy.mode = "unlimited";
  assert.equal(await canPlace(h.port, input), true);
});
test("a rejected approval cannot be used even by its handler", async () => {
  const h = harness();
  const request = await requestApproval(h.port, input);
  await decideApproval(h.port, {
    id: request.id,
    actor: admin,
    status: "rejected",
  });
  await assert.rejects(
    preparePlacement(h.port, {
      ...input,
      approval_id: request.id,
      executor: admin,
    }),
  );
});
test("resubmitting after rejection keeps history and retries reuse the open request", async () => {
  const h = harness();
  const first = await requestApproval(h.port, input);
  await decideApproval(h.port, {
    id: first.id,
    actor: admin,
    status: "rejected",
  });
  const second = await requestApproval(h.port, input);
  assert.notEqual(first.id, second.id);
  assert.equal(second.status, "pending");
  assert.equal(h.approvals.get(first.id)?.status, "rejected");
  assert.equal((await requestApproval(h.port, input)).id, second.id);
  await assert.rejects(
    requestApproval(h.port, { ...input, buyer_id: "other" }),
  );
});

test("rejection preserves its reason and only the corrected purchase can be approved", async () => {
  const h = harness();
  const first = await requestApproval(h.port, input);
  const decision = {
    id: first.id,
    actor: admin,
    status: "rejected" as const,
    rejection_reason: "  Remove three items.  ",
  };
  const rejected = await decideApproval(h.port, decision);
  assert.equal(rejected.rejection_reason, "Remove three items.");
  assert.equal(
    (await decideApproval(h.port, decision)).handled_at,
    rejected.handled_at,
  );
  await assert.rejects(
    decideApproval(h.port, { ...decision, rejection_reason: "Different" }),
  );
  await assert.rejects(
    decideApproval(h.port, { id: first.id, actor: admin, status: "approved" }),
  );
  const corrected = {
    ...input,
    amount: "7",
    snapshot: { items: [{ id: "item", quantity: 1 }], total: "7" },
    snapshot_hash: "corrected",
  };
  const next = await requestApproval(h.port, corrected);
  assert.equal(next.status, "pending");
  assert.equal(next.rejection_reason, undefined);
  assert.equal(
    h.approvals.get(first.id)?.rejection_reason,
    "Remove three items.",
  );
  assert.equal(h.approvals.get(first.id)?.amount, "10");
  assert.equal(h.budget().reserved, "0");
  assert.equal(h.events.size, 3);
  await decideApproval(h.port, {
    id: next.id,
    actor: admin,
    status: "approved",
  });
  await assert.rejects(
    preparePlacement(h.port, {
      ...input,
      approval_id: next.id,
      executor: admin,
    }),
  );
  assert.ok(
    await preparePlacement(h.port, {
      ...corrected,
      approval_id: next.id,
      executor: admin,
    }),
  );
});
test("a correction back within budget needs no second approval", async () => {
  const h = harness("8");
  const req = await requestApproval(h.port, input);
  await decideApproval(h.port, {
    id: req.id,
    status: "rejected",
    actor: admin,
  });
  assert.equal(await canPlace(h.port, input), false);
  assert.equal(
    await canPlace(h.port, { ...input, amount: "8", snapshot_hash: "changed" }),
    true,
  );
});
test("invalid reasons never close a request", async () => {
  const h = harness();
  const req = await requestApproval(h.port, input);
  const decision = { id: req.id, actor: admin, status: "rejected" as const };
  for (const reason of ["a".repeat(1001), 42, null, {}])
    await assert.rejects(
      decideApproval(h.port, {
        ...decision,
        rejection_reason: reason as string,
      }),
    );
  await assert.rejects(
    decideApproval(h.port, {
      ...decision,
      status: "approved",
      rejection_reason: "No",
    }),
  );
  assert.equal(h.approvals.get(req.id)?.status, "pending");
  assert.equal(
    (await decideApproval(h.port, { ...decision, rejection_reason: "  " }))
      .rejection_reason,
    undefined,
  );
});

test("purchase refusals carry Medusa's NOT_ALLOWED type and the original reason", async () => {
  const { port } = harness();
  await assert.rejects(preparePlacement(port, input), {
    type: "not_allowed",
    message: "Company approval required",
  });
});

test("approval storage failures do not expose database details as a business refusal", async () => {
  const { port } = harness();
  port.budget = async () => {
    throw new Error("sensitive database failure");
  };
  await assert.rejects(
    preparePlacement(port, input).catch((error) => {
      throw approvalCommandError(error);
    }),
    {
      type: "unexpected_state",
      message: "Unable to process the purchase approval",
    },
  );
});

const procurement = {
  ...admin,
  buyer_id: "procurement",
  customer_id: "purchaser",
};
for (const executor of [admin, procurement, input]) {
  test(
    "approved checkout for " +
      executor.buyer_id +
      " reserves a single unchanged purchase",
    async () => {
      const h = harness();
      const request = await requestApproval(h.port, input);
      const decision = {
        id: request.id,
        actor: admin,
        status: "approved",
      } as const;
      const approved = await decideApproval(h.port, decision);
      assert.equal(approved.handled_by, admin.buyer_id);
      await decideApproval(h.port, decision);
      const purchase = { ...input, approval_id: request.id, executor };
      for (const buyer of [admin, procurement, input])
        assert.equal(
          await canPlace(h.port, { ...purchase, executor: buyer }),
          true,
        );
      for (const invalid of [
        { ...purchase, snapshot_hash: "altered" },
        { ...purchase, amount: "11" },
        { ...purchase, executor: { ...procurement, role: "member" as const } },
        { ...purchase, executor: { ...executor, company_id: "B" } },
      ])
        await assert.rejects(preparePlacement(h.port, invalid));
      const receipt = (await preparePlacement(h.port, purchase))!;
      const second = {
        ...purchase,
        executor: executor === admin ? input : admin,
      };
      assert.equal(await canPlace(h.port, second), false);
      await assert.rejects(preparePlacement(h.port, second));
      await assert.rejects(
        preparePlacement(h.port, { ...second, idempotency_key: "second" }),
      );
      await completePlacement(h.port, receipt, "order");
      await assert.rejects(
        preparePlacement(h.port, { ...second, idempotency_key: "second" }),
      );
      assert.equal(h.approvals.get(request.id)?.consumed_order_id, "order");
    },
  );
}
test("completed cart authorization requires an unchanged live hold and never creates one", async () => {
  const h = harness();
  h.policy.mode = "unlimited";
  const probe = {
    ...input,
    verify_existing_hold: true,
    idempotency_key: "provider-check",
  };
  assert.equal(await canPlace(h.port, probe), false);
  await assert.rejects(preparePlacement(h.port, probe));
  const receipt = (await preparePlacement(h.port, input))!;
  assert.equal(await canPlace(h.port, probe), true);
  assert.equal(await canPlace(h.port, { ...probe, amount: "11" }), false);
  assert.equal(
    await canPlace(h.port, { ...probe, snapshot_hash: "changed" }),
    false,
  );
  await completePlacement(h.port, receipt, "order");
  assert.equal(await canPlace(h.port, probe), false);
});
test("returning cart one keeps cart two and its review independent", async () => {
  const h = harness();
  const first = await requestApproval(h.port, input);
  const second = await requestApproval(h.port, {
    ...input,
    cart_id: "cart2",
    snapshot_hash: "hash2",
    idempotency_key: "place2",
  });
  assert.notEqual(first.id, second.id);
  await decideApproval(h.port, {
    id: first.id,
    actor: admin,
    status: "rejected",
    rejection_reason: "Use twelve",
  });
  const corrected = await requestApproval(h.port, {
    ...input,
    snapshot_hash: "corrected",
    amount: "120",
    snapshot: { items: [{ id: "item", quantity: 12 }], total: "120" },
  });
  assert.equal(h.approvals.get(first.id)?.snapshot_hash, "hash1");
  assert.equal((await h.port.cartApproval("cart"))?.id, corrected.id);
  assert.deepEqual(await h.port.cartApproval("cart2"), second);
});
test("a failed payment releases the same approved purchase for another eligible buyer", async () => {
  const h = harness();
  const req = await requestApproval(h.port, input);
  await decideApproval(h.port, {
    id: req.id,
    actor: admin,
    status: "approved",
  });
  const purchase = { ...input, approval_id: req.id, executor: admin };
  const attempt = (await preparePlacement(h.port, purchase))!;
  const retry = { ...purchase, executor: input, idempotency_key: "retry" };
  assert.equal(await canPlace(h.port, retry), false);
  await compensatePlacement(h.port, attempt);
  assert.equal(await canPlace(h.port, retry), true);
  const second = (await preparePlacement(h.port, retry))!;
  await completePlacement(h.port, second, "order");
  await assert.rejects(completePlacement(h.port, attempt, "other"));
  assert.equal(h.budget().committed, input.amount);
});
