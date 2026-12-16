import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import B2BCoreService from "../src/modules/b2b-core/service.ts";

function fixture() {
  const memberships: any[] = [];
  const contexts: any[] = [];
  const buyers: any[] = [];
  const companies = [{ id: "A" }, { id: "B" }];
  const groups = [{ id: "resellers" }];
  const locks: string[] = [];
  const container: any = {
    baseRepository: {
      getFreshManager: () => ({}),
      serialize: async (value: any) => value,
      transaction: async (fn: any) =>
        fn({
          execute: async (sql: string) => {
            locks.push(sql);
            return [];
          },
        }),
    },
    event_bus: { emit: async () => {} },
    b2bBuyerService: {
      list: async (filters: any) =>
        buyers.filter((b) =>
          Object.entries(filters).every(([key, value]) => b[key] === value),
        ),
      create: async (rows: any[]) =>
        rows.map((row) => {
          const buyer = { id: `buyer-${buyers.length}`, ...row };
          buyers.push(buyer);
          return buyer;
        }),
      update: async (rows: any[]) =>
        rows.map((row) => {
          const buyer = buyers.find((b) => b.id === row.selector.id);
          Object.assign(buyer, row.data);
          return buyer;
        }),
    },
    b2bCompanyService: {
      list: async (filters: any) =>
        companies.filter(
          (c) =>
            !filters.id ||
            (Array.isArray(filters.id)
              ? filters.id.includes(c.id)
              : filters.id === c.id),
        ),
    },
    b2bCompanyGroupService: {
      list: async (filters: any) =>
        groups.filter(
          (g) =>
            !filters.id ||
            (Array.isArray(filters.id)
              ? filters.id.includes(g.id)
              : filters.id === g.id),
        ),
    },
    b2bCompanyGroupMembershipService: {
      list: async (filters: any) =>
        memberships.filter((m) =>
          Object.entries(filters).every(([key, value]) =>
            Array.isArray(value) ? value.includes(m[key]) : m[key] === value,
          ),
        ),
      create: async (rows: any[]) =>
        rows.map((row) => {
          const membership = { id: `membership-${memberships.length}`, ...row };
          memberships.push(membership);
          return membership;
        }),
      softDelete: async (ids: string[]) => {
        for (const id of ids) {
          const index = memberships.findIndex((m) => m.id === id);
          if (index >= 0) memberships.splice(index, 1);
        }
      },
    },
    b2bOrderContextService: {
      update: async (rows: any[]) =>
        rows.map((row) => {
          const context = contexts.find((c) => c.id === row.selector.id);
          Object.assign(context, row.data);
          return context;
        }),
      list: async (filters: any) =>
        contexts.filter((c) => c.order_id === filters.order_id),
      create: async (rows: any[]) =>
        rows.map((row) => {
          const context = { id: `ctx-${contexts.length}`, ...row };
          contexts.push(context);
          return context;
        }),
    },
    b2bCartContextService: {
      list: async (filters: any) =>
        contexts.filter((c) => c.cart_id === filters.cart_id),
      create: async (rows: any[]) =>
        rows.map((row) => {
          const context = { id: `ctx-${contexts.length}`, ...row };
          contexts.push(context);
          return context;
        }),
    },
  };
  return {
    service: new B2BCoreService(container, { commerce: { mode: "mixed" } }),
    memberships,
    contexts,
    groups,
    locks,
  };
}

test("company-group membership is idempotent and removing it permits a later grant", async () => {
  const { service, memberships, locks } = fixture();
  await service.addCompaniesToGroup("resellers", ["A", "A", "B"]);
  await service.addCompaniesToGroup("resellers", ["A"]);
  assert.equal(memberships.length, 2);
  assert.deepEqual(await service.getCompanyGroupIds("A"), ["resellers"]);
  await service.removeCompaniesFromGroup("resellers", ["A"]);
  assert.deepEqual(await service.getCompanyGroupIds("A"), []);
  await service.addCompaniesToGroup("resellers", ["A"]);
  assert.equal(memberships.length, 2);
  assert.ok(locks.some((sql) => sql.includes("for update")));
});

test("membership rejects unknown companies before writing any membership", async () => {
  const { service, memberships } = fixture();
  await assert.rejects(
    service.addCompaniesToGroup("resellers", ["A", "missing"]),
    /Company|Companies|companies/,
  );
  assert.equal(memberships.length, 0);
});

test("deleted groups no longer contribute a commercial audience", async () => {
  const { service, groups } = fixture();
  await service.addCompaniesToGroup("resellers", ["A"]);
  groups.splice(0);
  assert.deepEqual(await service.getCompanyGroupIds("A"), []);
});

for (const kind of ["Cart", "Order"] as const) {
  test(`${kind} context retry preserves provenance and rejects reassignment`, async () => {
    const { service, contexts } = fixture();
    const attach =
      kind === "Cart"
        ? service.attachCartContext.bind(service)
        : service.attachOrderContext.bind(service);
    const id =
      kind === "Cart"
        ? { cart_id: "cart" }
        : { order_id: "order", snapshot: { company: { id: "A" } } };
    const first = await attach({
      ...id,
      company_id: "A",
      customer_id: "alice",
      origin: "store",
    } as any);
    const retry = await attach({
      ...id,
      company_id: "A",
      customer_id: "bob",
      origin: "admin",
    } as any);
    assert.equal(first.created, true);
    assert.equal(retry.created, false);
    assert.equal(retry.context.customer_id, "alice");
    assert.equal(retry.context.origin, "store");
    assert.equal(contexts.length, 1);
    await assert.rejects(
      attach({ ...id, company_id: "B", customer_id: "bob" } as any),
      /attribut|company|Company/,
    );
  });
}

test("revoking and regranting a Buyer retains its original identity without duplicate assignments", async () => {
  const { service } = fixture();
  const buyer = await service.grantBuyer("A", "alice");
  assert.equal(buyer.active, true);
  assert.equal((await service.grantBuyer("A", "alice")).id, buyer.id);
  await service.revokeBuyer("A", "alice");
  assert.equal(buyer.active, false);
  const restored = await service.grantBuyer("A", "alice");
  assert.equal(restored.id, buyer.id);
  assert.equal(restored.active, true);
});

test("placement initializes once without replacing the original Order snapshot or initiator", async () => {
  const { service } = fixture();
  const original = {
    order_id: "order",
    company_id: "A",
    customer_id: "alice",
    origin: "store" as const,
    snapshot: { company: { id: "A", name: "Historic" } },
  };
  await service.attachOrderContext(original);
  await service.attachOrderContext({
    ...original,
    placed_by_actor_type: "customer",
    placed_by_actor_id: "colleague",
  });
  const { context } = await service.attachOrderContext({
    ...original,
    customer_id: "replay",
    snapshot: { company: { id: "A", name: "Changed" } },
    placed_by_actor_type: "customer",
    placed_by_actor_id: "replay",
  });
  assert.equal(context.placed_by_actor_id, "colleague");
  assert.equal(context.customer_id, "alice");
  assert.deepEqual(context.snapshot, original.snapshot);
});


test("Buyer grants lock the Company before the membership resource shared with invitation acceptance", async () => {
  const { service, locks } = fixture();
  await service.grantBuyer("A", "alice");
  const companyLock = locks.findIndex(sql => sql.includes("b2b_company") && sql.includes("for update"));
  const membershipLock = locks.findIndex(sql => sql.includes("pg_advisory_xact_lock"));
  assert.ok(companyLock >= 0 && companyLock < membershipLock, "Company then Buyer is the shared transaction lock order");
});

test("explicit company admin rights stay scoped and never upgrade a returning member", async () => {
  const { service } = fixture();
  const a = await service.grantBuyer("A", "alice", { buyer_role: "admin" });
  assert.equal(a.role, "admin");
  const b = await service.grantBuyer("B", "alice", { buyer_role: "member" });
  assert.equal(b.role, "member");
  assert.equal((await service.grantBuyer("B", "alice")).role, "member");
  await service.revokeBuyer("B", "alice");
  const restored = await service.grantBuyer("B", "alice", { buyer_role: "admin" });
  assert.equal(restored.id, b.id);
  assert.equal(restored.role, "member");
  assert.equal((await service.grantBuyer("A", "alice")).role, "admin");
});

test("grant defaults to Member, retains active rights and protects the final responsible buyer", async () => {
  const { service } = fixture();
  const actor = { actor: { type: "user" as const, id: "merchant" }, origin: "admin" as const };
  const admin = await service.grantBuyer("A", "alice", { ...actor, buyer_role: "admin" });
  const member = await service.grantBuyer("A", "bob", actor);
  assert.equal(admin.role, "admin");
  assert.equal(member.role, "member");
  assert.equal((await service.grantBuyer("A", "alice", { ...actor, buyer_role: "member" })).role, "admin");
  assert.equal((await service.grantBuyer("A", "bob", { ...actor, buyer_role: "admin" })).role, "member");
  await service.grantBuyer("B", "bob", { ...actor, buyer_role: "admin" });
  await assert.rejects(service.setCompanyBuyerRole("A", "alice", "member", actor), /at least one active Company Admin/);
  await assert.rejects(service.setCompanyBuyerRole("A", "bob", "admin", { actor: { type: "customer", id: "bob" }, origin: "store" }), (error: any) => error.type === "forbidden");
  await assert.rejects(service.revokeBuyer("A", "alice", actor), /at least one active Company Admin/);
  assert.equal(admin.active, true);
  await service.setCompanyBuyerRole("A", "bob", "admin", actor);
  await service.revokeBuyer("A", "alice", actor);
  assert.equal(admin.active, false);
  await assert.rejects(service.revokeBuyer("A", "bob", actor), /at least one active Company Admin/);
  assert.equal((await service.grantBuyer("A", "alice", actor)).role, "member");
});
