import { test } from "node:test";
import assert from "node:assert/strict";
import { createApprovalsExtension } from "../src/extensions";
import { B2BExtensionRegistry } from "@mantajs/core/extensions";
import type {
  B2BCheckoutPrepareInput,
  B2BExtensionContext,
} from "@mantajs/core/extensions";
const input: B2BCheckoutPrepareInput = {
  schema_version: 1,
  operation: "cart.complete",
  commerce_type: "b2b",
  company_id: "A",
  customer_id: "customer",
  actor: { type: "customer", id: "customer" },
  origin: "store",
  cart_id: "cart",
  currency_code: "eur",
  region_id: "region",
  sales_channel_id: "channel",
  email: null,
  items: [],
  total: 10,
  credit_lines: [],
  idempotency_key: "checkout1",
};
function context(
  role: "admin" | "member",
  calls: { checks: number; holds: number },
): B2BExtensionContext {
  return {
    container: {
      resolve: (name: string) =>
        name === "b2b_core"
          ? {
              retrieveCompany: async () => ({ status: "active" }),
              listBuyers: async () => [
                {
                  id: "membershipA",
                  company_id: "A",
                  customer_id: "customer",
                  active: true,
                  role,
                },
              ],
            }
          : {
              activeForResource: async () => undefined,
              assertCartMutable: async () => undefined,
              canPlace: async (candidate: {
                buyer_id: string;
                role: string;
              }) => {
                assert.equal(candidate.buyer_id, "membershipA");
                assert.equal(candidate.role, role);
                calls.checks++;
                return true;
              },
              preparePlacement: async () => {
                calls.holds++;
                return { id: "receipt", generation: 1, budget_id: "budget" };
              },
            },
    } as unknown as B2BExtensionContext["container"],
  };
}
test("Company Admin checkout bypasses Member quota and snapshot resolver", async () => {
  const calls = { checks: 0, holds: 0 };
  const extension = createApprovalsExtension({
    resolvePlacement: async () => {
      throw new Error("Member adapter must not affect Admin");
    },
  });
  assert.equal(
    await extension.prepareCheckout!(input, context("admin", calls)),
    undefined,
  );
  assert.deepEqual(calls, { checks: 0, holds: 0 });
});
test("Member preflight reloads scoped membership and only lifecycle takes hold", async () => {
  const calls = { checks: 0, holds: 0 };
  const extension = createApprovalsExtension({
    resolvePlacement: async () => ({
      cart_id: "cart",
      currency_code: "eur",
      amount: "10",
      snapshot: { total: "10", company_id: "A" },
    }),
  });
  assert.equal(
    await extension.authorizeMemberPlacement(input, context("member", calls)),
    true,
  );
  assert.deepEqual(calls, { checks: 1, holds: 0 });
  await extension.prepareCheckout!(input, context("member", calls));
  assert.deepEqual(calls, { checks: 1, holds: 1 });
});
test("disabled provider never grants Member placement", async () => {
  const extension = createApprovalsExtension({
    isEnabled: () => false,
    resolvePlacement: async () => {
      throw new Error("disabled");
    },
  });
  assert.equal(
    await extension.authorizeMemberPlacement(
      input,
      context("member", { checks: 0, holds: 0 }),
    ),
    false,
  );
});

test("Company cart mutation callback preserves pending lock without a monetary resolver", async () => {
  let checked = "";
  const ctx = {
    container: {
      resolve: () => ({
        assertCartMutable: async (id: string) => {
          checked = id;
          throw new Error("pending approval");
        },
      }),
    },
  } as unknown as B2BExtensionContext;
  const extension = createApprovalsExtension({
    resolvePlacement: async () => {
      throw new Error("unused");
    },
  });
  await assert.rejects(
    extension.authorizeCompanyAction(
      {
        schema_version: 1,
        action: "cart.prepare",
        company_id: "A",
        buyer_id: "membershipA",
        customer_id: "customer",
        origin: "store",
        cart_id: "locked",
      },
      ctx,
    ),
  );
  assert.equal(checked, "locked");
});
test("Admin takeover of pending Member cart requires explicit invalidation", async () => {
  const ctx = context("admin", { checks: 0, holds: 0 });
  const original = ctx.container.resolve.bind(ctx.container);
  const wrapped = {
    container: {
      resolve: (name: string) =>
        name === "approval"
          ? { activeForResource: async () => ({ status: "pending" }) }
          : original(name),
    },
  } as unknown as B2BExtensionContext;
  const extension = createApprovalsExtension({
    resolvePlacement: async () => {
      throw new Error("unused");
    },
  });
  await assert.rejects(extension.prepareCheckout!(input, wrapped));
});

test("factory registers with the real Core extension registry", () => {
  const extension = createApprovalsExtension({
    resolvePlacement: async () => {
      throw new Error("not invoked at registration");
    },
  });
  const registry = new B2BExtensionRegistry();
  registry.register(extension);
  assert.equal(registry.has("authorizeMemberPlacement"), true);
  assert.equal(registry.has("authorizeCompanyAction"), true);
  assert.equal(registry.list()[0].id, "mantajs.approvals");
});
test("the requester and active company admins can check out a cart or proposal", async () => {
  const extension = createApprovalsExtension({
    resolvePlacement: async () => ({
      cart_id: "cart",
      currency_code: "eur",
      amount: "300",
      snapshot: { amount: "300" },
    }),
  });
  const holds: any[] = [];
  const container = {
    resolve: (name: string) =>
      ({
        b2b_core: {
          retrieveCompany: async () => ({ status: "active" }),
          listBuyers: async ({ customer_id }: any) => [
            {
              id: "buyer-" + customer_id,
              customer_id,
              company_id: "A",
              active: true,
              role: ["alice", "bob"].includes(customer_id) ? "member" : "admin",
            },
          ],
        },
        approval: {
          activeForResource: async () => ({
            id: "approval",
            company_id: "A",
            buyer_id: "buyer-alice",
            customer_id: "alice",
            status: "approved",
            handled_by: "buyer-alex",
            snapshot: { revision: 1, proposition_id: "prop" },
          }),
          preparePlacement: async (value: any) => {
            holds.push(value);
            return { id: "hold", generation: 1, budget_id: "budget" };
          },
        },
        b2b_proposition_management: {
          listPropositions: async () => [{ id: "prop", revision: 1 }],
          listPropositionAcceptances: async () => [
            {
              id: "accept",
              accepted_by_customer_id: "alice",
              financial_snapshot: {
                amount: "300",
                company_id: "A",
                currency_code: "eur",
                revision: 1,
                proposition_id: "prop",
              },
            },
          ],
        },
      })[name],
  } as unknown as B2BExtensionContext["container"];
  const context = { container };
  const checkout = (id: string) =>
    extension.prepareCheckout(
      { ...input, actor: { type: "customer", id }, customer_id: id },
      context,
    );
  const draft = (id: string, revision = 1) =>
    extension.prepareDraftPlacement(
      {
        actor: { id },
        customer_id: id,
        company_id: "A",
        resource_reference: { id: "draft" },
        resource_revision: revision,
        proposition_id: "prop",
        acceptance_id: "accept",
        idempotency_key: "draft-attempt",
      },
      context,
    );
  for (const id of ["bob"]) {
    await assert.rejects(checkout(id));
    await assert.rejects(draft(id));
  }
  await assert.rejects(draft("alex", 2));
  await checkout("alex");
  await draft("alex");
  assert.equal(holds.length, 2);
  for (const hold of holds) {
    assert.equal(hold.customer_id, "alice");
    assert.equal(hold.executor.customer_id, "alex");
    assert.equal(hold.approval_id, "approval");
  }
  for (const id of ["other-admin", "alice"]) {
    await assert.rejects(draft(id, 2));
    await checkout(id);
    await draft(id);
    for (const hold of holds.slice(-2)) {
      assert.equal(hold.customer_id, "alice");
      assert.equal(hold.executor.customer_id, id);
    }
  }
});
