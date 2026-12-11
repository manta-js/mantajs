import test from "node:test";
import assert from "node:assert/strict";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  writeMinimum,
  evaluateCartMinimum,
  type WriteMinimumInput,
} from "../src/lib/runtime";
import { purchaseRulesExtension } from "../src/extensions";
import { adminSetMinimum, storeCartMinimum } from "../src/lib/api";
function fixture() {
  const records: Record<string, any>[] = [];
  const state = {
    company: { id: "company_a", currency_code: "eur", status: "active" },
    cart: {
      id: "cart_a",
      currency_code: "eur",
      completed_at: null,
      item_total: "96",
      item_tax_total: "16",
      metadata: { minimum_amount: 0 },
    },
  };
  const svc = {
    listPurchaseRuleVersions: async () => [],
    listCurrentRules: async () => [],
    listPurchaseRulesSettings: async () => [],
    listPurchaseMinimumVersions: async (
      filters: Record<string, unknown>,
      config: any = {},
    ) =>
      records
        .filter((row) =>
          Object.entries(filters).every(([key, value]) => row[key] === value),
        )
        .sort((a, b) => b.version - a.version)
        .slice(0, config.take ?? records.length),
    createPurchaseMinimumVersions: async (row: any) => {
      if (
        records.some(
          (prior) =>
            prior.request_key === row.request_key ||
            (prior.policy_key === row.policy_key &&
              prior.version === row.version),
        )
      )
        throw Object.assign(new Error("unique constraint"), { code: "23505" });
      const record = { ...row, id: `pminv_${records.length + 1}` };
      records.push(record);
      return record;
    },
  };
  const container = {
    resolve: (key: string) => {
      if (key === "purchase_rules") return svc;
      if (key === "user")
        return {
          retrieveUser: async (id: string) => {
            if (id !== "user_1") throw new Error("User not found");
            return { id };
          },
        };
      if (key === "b2b_core")
        return {
          getCompanyGroupIds: async () => [],
          listCartContexts: async () => [
            { company_id: state.company.id, cart_id: state.cart.id },
          ],
          retrieveCompany: async () => state.company,
        };
      if (key === "query")
        return { graph: async () => ({ data: [state.cart] }) };
      throw new Error(`Unexpected dependency ${key}`);
    },
  } as unknown as MedusaContainer;
  return { container, records, state };
}
const input: WriteMinimumInput = {
  scope: "shop",
  scope_id: "default",
  currency_code: "eur",
  amount: "100",
  expected_version: 0,
  reason: "Default wholesale minimum",
  request_key: "request_1",
  actor_id: "user_1",
};
test("policy write is audited, idempotent and never accepts stale edits", async () => {
  const { container, records } = fixture();
  const first = await writeMinimum(container, input);
  assert.equal(first.actor_id, "user_1");
  assert.equal(first.reason, input.reason);
  assert.equal(first.version, 1);
  assert.equal((await writeMinimum(container, input)).id, first.id);
  assert.equal(records.length, 1);
  await assert.rejects(
    () => writeMinimum(container, { ...input, amount: "0" }),
    /different input/,
  );
  await assert.rejects(
    () => writeMinimum(container, { ...input, request_key: "request_stale" }),
    /changed/,
  );
  const second = await writeMinimum(container, {
    ...input,
    amount: null,
    expected_version: 1,
    request_key: "request_2",
    reason: "Inherit default",
  });
  assert.equal(second.version, 2);
  assert.equal(records.length, 2);
  assert.equal(records[0].amount, "100");
});
test("competing writers yield one committed version and one conflict", async () => {
  const { container, records } = fixture();
  const results = await Promise.allSettled([
    writeMinimum(container, input),
    writeMinimum(container, {
      ...input,
      request_key: "request_competing",
      amount: "120",
    }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(records.length, 1);
  assert.match(
    String(
      (results.find((r) => r.status === "rejected") as PromiseRejectedResult)
        .reason,
    ),
    /Concurrent|changed/,
  );
});
test("a merchant cart waiver works without a proposal and expires with Company context", async () => {
  const { container, state } = fixture();
  await writeMinimum(container, input);
  assert.equal(
    (await evaluateCartMinimum(container, "cart_a", "company_a")).allowed,
    false,
  );
  await writeMinimum(container, {
    ...input,
    scope: "cart",
    scope_id: "cart_a",
    amount: "0",
    request_key: "cart_waiver",
    reason: "Approved small trial",
  });
  const result = await evaluateCartMinimum(container, "cart_a", "company_a");
  assert.equal(result.allowed, true);
  assert.equal(result.source, "cart");
  state.company.id = "company_b";
  assert.equal(
    (await evaluateCartMinimum(container, "cart_a", "company_b")).allowed,
    false,
  );
  await assert.rejects(
    () => evaluateCartMinimum(container, "cart_a", "company_a"),
    /Company/,
  );
});
test("invalid Company currency, completed cart, blank reason and spoofed fields are refused", async () => {
  const { container, state } = fixture();
  await assert.rejects(
    () =>
      writeMinimum(container, {
        ...input,
        scope: "company",
        scope_id: "company_a",
        currency_code: "usd",
      }),
    /currency/,
  );
  state.cart.completed_at = "2026-11-24" as any;
  await assert.rejects(
    () =>
      writeMinimum(container, { ...input, scope: "cart", scope_id: "cart_a" }),
    /completed/,
  );
  await assert.rejects(() =>
    writeMinimum(container, { ...input, reason: " " }),
  );
  await assert.rejects(
    () => writeMinimum(container, { ...input, actor_id: "" }),
    /merchant/,
  );
  await assert.rejects(
    () => writeMinimum(container, { ...input, actor_id: "customer_1" }),
    /merchant User/,
  );
  await assert.rejects(() =>
    writeMinimum(container, { ...input, metadata: { amount: 0 } } as any),
  );
});
test("checkout validator blocks below amount minimum; B2C bypasses, backend amount remains out of scope", async () => {
  const { container } = fixture();
  await writeMinimum(container, input);
  const validate = purchaseRulesExtension().validatePurchase!;
  await assert.rejects(
    () =>
      Promise.resolve(
        validate(
          {
            items: [],
            operation: "cart.complete",
            commerce_type: "b2b",
            cart_id: "cart_a",
            company_id: "company_a",
          } as any,
          { container },
        ),
      ),
    /Minimum merchandise/,
  );
  await validate({ operation: "cart.complete", commerce_type: "b2c" } as any, {
    container: {
      resolve: () => {
        throw new Error("Should not load rules");
      },
    } as any,
  });
  for (const operation of ["draft.create", "order.create"]) {
    await validate(
      {
        operation,
        commerce_type: "b2b",
        company_id: "company_a",
        items: [],
      } as any,
      { container },
    );
  }
});
test("HTTP handlers reject Store attempts to change policy and anonymous reads", async () => {
  await assert.rejects(
    () =>
      adminSetMinimum(
        {
          auth_context: { actor_type: "customer", actor_id: "customer_a" },
          body: input,
        } as any,
        {} as any,
      ),
    /Authentication/,
  );
  for (const handler of [adminSetMinimum, storeCartMinimum]) {
    await assert.rejects(() => handler({} as any, {} as any), /Authentication/);
  }
});
