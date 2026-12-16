import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import B2BCoreService from "../src/modules/b2b-core/service.ts";
import { MessageAggregator } from "@medusajs/framework/utils";
import { B2BEvents } from "../src/extensions/index.ts";

type Row = Record<string, any>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** In-memory module with real decorators: begin/commit/rollback are observable. */
function fixture(opts: { failBuyer?: boolean; callerManaged?: boolean } = {}) {
  let service: B2BCoreService;
  const sequence: string[] = [];
  const contexts: any[] = [];
  const delivered: { name: string; data: any }[] = [];
  const tables: Record<string, Row[]> = {
    Company: [{ id: "A", name: "Atelier", status: "active" }],
    CompanyAddress: [
      { id: "billing-A", company_id: "A", kind: "billing", city: "Paris" },
    ],
    Buyer: [],
    CompanyGroup: [{ id: "trade" }],
    CompanyGroupMembership: [],
  };
  let seq = 0;
  const crud = (entity: string, action: string, id: string, context: any) =>
    ((service as any).interceptEntityMutationEvents as any).call(
      service,
      action,
      { meta: { className: `B2b${entity}` }, entity: { id } },
      context,
    );
  const matches = (row: Row, filters: Row) =>
    Object.entries(filters).every(([k, v]) =>
      Array.isArray(v) ? v.includes(row[k]) : row[k] === v,
    );
  const repo = (entity: string) => ({
    list: async (filters: Row = {}) =>
      tables[entity].filter((r) => !r.deleted && matches(r, filters)),
    create: async (rows: Row[], context: any) => {
      contexts.push(context);
      if (entity === "Buyer" && opts.failBuyer) throw new Error("buyer failed");
      return rows.map((row) => {
        const created = { id: `${entity}-${++seq}`, ...row };
        tables[entity].push(created);
        crud(entity, "afterCreate", created.id, context);
        return { ...created };
      });
    },
    update: async (rows: Row[], context: any) =>
      rows.map(({ selector, data }) => {
        const row = tables[entity].find((r) => r.id === selector.id)!;
        Object.assign(row, data);
        crud(entity, "afterUpdate", row.id, context);
        return { ...row };
      }),
    softDelete: async (ids: string[], context: any) => {
      for (const id of ids) {
        tables[entity].find((r) => r.id === id)!.deleted = true;
        crud(entity, "afterUpdate", id, context);
      }
    },
  });
  const container: any = {
    baseRepository: {
      getFreshManager: () => ({}),
      serialize: async (value: any) => value,
      transaction: async (callback: any) => {
        sequence.push("begin");
        const snapshot = structuredClone(tables);
        try {
          const result = await callback({
            execute: async () => [],
            flush: async () => {},
          });
          sequence.push("commit");
          return result;
        } catch (e) {
          for (const key of Object.keys(tables)) tables[key] = snapshot[key];
          sequence.push("rollback");
          throw e;
        }
      },
    },
    event_bus: {
      emit: async (events: any[]) => {
        if (!opts.callerManaged)
          assert.equal(sequence.at(-1), "commit", "emitted before commit");
        for (const event of [events].flat()) {
          sequence.push(event.name);
          delivered.push({ name: event.name, data: event.data });
        }
      },
    },
    b2bCompanyService: repo("Company"),
    b2bCompanyAddressService: repo("CompanyAddress"),
    b2bBuyerService: repo("Buyer"),
    b2bCompanyGroupService: repo("CompanyGroup"),
    b2bCompanyGroupMembershipService: repo("CompanyGroupMembership"),
  };
  service = new B2BCoreService(container, { commerce: { mode: "mixed" } });
  const business = () =>
    delivered.filter((e) => e.name.startsWith("b2b.")).map((e) => e);
  return { service, sequence, delivered, business, tables, contexts };
}

const admin = { actor: { type: "user" as const, id: "u_1" }, origin: "admin" as const };

function assertEnvelope(data: any, resource: string, companyId: string) {
  assert.match(data.event_id, UUID);
  assert.equal(data.schema_version, 1);
  assert.ok(!Number.isNaN(Date.parse(data.occurred_at)));
  assert.equal(data.company_id, companyId);
  assert.equal(data.resource.type, resource);
  assert.equal(typeof data.resource.id, "string");
}

test("Company creation emits CRUD events and b2b.company.created after commit, with an explicit unknown system actor", async () => {
  const { service, sequence, business } = fixture();
  const company = await service.createCompanyWithBilling({
    name: "Nouvelle",
    status: "pending",
    billing_address: { city: "Lyon" },
  });
  assert.equal(sequence[0], "begin");
  assert.equal(sequence[1], "commit");
  assert.ok(sequence.includes("b2b_core.b2b-company.created"));
  assert.ok(sequence.includes("b2b_core.b2b-company-address.created"));
  const [created] = business();
  assert.equal(created.name, B2BEvents.COMPANY_CREATED);
  assertEnvelope(created.data, "company", company.id);
  assert.deepEqual(created.data.actor, { type: "system", id: null, unknown: true });
  assert.equal(created.data.origin, "system");
  assert.equal(created.data.action, "created");
  assert.deepEqual(created.data.to, { status: "pending" });
});

test("self registration commits Company and Buyer together before any event (EXT-05)", async () => {
  const { service, sequence, business, tables } = fixture();
  const company = await service.registerCompanyForCustomer({
    customer_id: "alice",
    name: "Registered",
    currency_code: "eur",
    billing_address: { city: "Nantes" },
  });
  assert.equal(tables.Buyer[0].role, "admin");
  assert.deepEqual(sequence.slice(0, 2), ["begin", "commit"]);
  assert.equal(sequence.filter((s) => s === "commit").length, 1);
  const events = business();
  assert.deepEqual(
    events.map((e) => e.name),
    [B2BEvents.COMPANY_CREATED, B2BEvents.BUYER_GRANTED],
  );
  for (const event of events) {
    assertEnvelope(event.data, event.name === B2BEvents.COMPANY_CREATED ? "company" : "buyer", company.id);
    assert.deepEqual(event.data.actor, { type: "customer", id: "alice" });
    assert.equal(event.data.origin, "store");
  }
  assert.notEqual(events[0].data.event_id, events[1].data.event_id);
});

test("registration rollback after the Company insert but before the Buyer emits nothing and keeps nothing", async () => {
  const { service, sequence, delivered, tables } = fixture({ failBuyer: true });
  await assert.rejects(
    service.registerCompanyForCustomer({
      customer_id: "alice",
      name: "Doomed",
      currency_code: "eur",
      billing_address: { city: "Nantes" },
    }),
    /buyer failed/,
  );
  assert.deepEqual(sequence, ["begin", "rollback"]);
  assert.deepEqual(delivered, []);
  assert.equal(tables.Company.length, 1);
});

test("Buyer grant/revoke emit transitions only; idempotent replays emit no business event", async () => {
  const { service, business } = fixture();
  await service.grantBuyer("A", "bob", admin);
  await service.grantBuyer("A", "bob", admin);
  await service.revokeBuyer("A", "bob", admin);
  await service.revokeBuyer("A", "bob", admin);
  await service.grantBuyer("A", "bob");
  const events = business();
  assert.deepEqual(
    events.map((e) => e.name),
    [B2BEvents.BUYER_GRANTED, B2BEvents.BUYER_REVOKED, B2BEvents.BUYER_GRANTED],
  );
  const [granted, revoked, regranted] = events.map((e) => e.data);
  assertEnvelope(granted, "buyer", "A");
  assert.equal(granted.customer_id, "bob");
  assert.deepEqual(granted.actor, admin.actor);
  assert.equal(granted.origin, "admin");
  assert.deepEqual([granted.from, granted.to], [{ active: null }, { active: true }]);
  assert.deepEqual([revoked.from, revoked.to], [{ active: true }, { active: false }]);
  assert.deepEqual([regranted.from, regranted.to], [{ active: false }, { active: true }]);
  assert.deepEqual(regranted.actor, { type: "system", id: null, unknown: true });
  assert.equal(new Set(events.map((e) => e.data.event_id)).size, 3);
});

test("Company status transitions emit from/to; other edits and same-status saves do not", async () => {
  const { service, business, delivered } = fixture();
  await service.updateCompany("A", { name: "Renamed" }, admin);
  await service.updateCompany("A", { status: "active" }, admin);
  assert.deepEqual(business(), []);
  assert.ok(delivered.some((e) => e.name === "b2b_core.b2b-company.updated"));
  const updated = await service.updateCompany("A", { status: "suspended" }, admin);
  assert.equal(updated.status, "suspended");
  const [changed] = business();
  assert.equal(changed.name, B2BEvents.COMPANY_STATUS_CHANGED);
  assertEnvelope(changed.data, "company", "A");
  assert.deepEqual([changed.data.from, changed.data.to], [{ status: "active" }, { status: "suspended" }]);
});

test("group membership events cover only real additions and removals", async () => {
  const { service, business } = fixture();
  await service.addCompaniesToGroup("trade", ["A", "A"], admin);
  await service.addCompaniesToGroup("trade", ["A"], admin);
  await service.removeCompaniesFromGroup("trade", ["A"], admin);
  await service.removeCompaniesFromGroup("trade", ["A"], admin);
  const events = business();
  assert.deepEqual(
    events.map((e) => e.name),
    [B2BEvents.COMPANY_GROUP_COMPANY_ADDED, B2BEvents.COMPANY_GROUP_COMPANY_REMOVED],
  );
  for (const { data } of events) {
    assertEnvelope(data, "company_group_membership", "A");
    assert.equal(data.company_group_id, "trade");
  }
});

test("company address create/update/delete emit one event each, after commit", async () => {
  const { service, business } = fixture();
  const created = await service.saveCompanyStoreAddress(
    "A",
    { kind: "shipping", city: "Lille" },
    undefined,
    { actor: { type: "customer", id: "alice" }, origin: "store" },
  );
  await service.saveCompanyStoreAddress("A", { city: "Arras" }, created.id);
  await service.removeCompanyStoreAddress("A", created.id);
  await service.saveBillingAddress("A", { city: "Rouen" }, admin);
  const events = business();
  assert.deepEqual(
    events.map((e) => e.name),
    [
      B2BEvents.COMPANY_ADDRESS_CREATED,
      B2BEvents.COMPANY_ADDRESS_UPDATED,
      B2BEvents.COMPANY_ADDRESS_DELETED,
      B2BEvents.COMPANY_ADDRESS_UPDATED,
    ],
  );
  assert.deepEqual(events[0].data.actor, { type: "customer", id: "alice" });
  assert.equal(events[0].data.kind, "shipping");
  assert.equal(events[3].data.kind, "billing");
  for (const { data } of events) assertEnvelope(data, "company_address", "A");
});

test("a failed business mutation emits neither CRUD nor business events", async () => {
  const { service, delivered } = fixture();
  await assert.rejects(service.grantBuyer("missing", "bob", admin), /Company not found/);
  await assert.rejects(
    service.removeCompanyStoreAddress("A", "billing-A"),
    /billing/,
  );
  assert.deepEqual(delivered, []);
});

test("@MedusaContext keeps its historical positional index on every business method", () => {
  const index = (B2BCoreService.prototype as any).MedusaContextIndex_;
  // HEAD positions (before provenance was added) must not move.
  assert.deepEqual(
    {
      createCompanyWithBilling: index.createCompanyWithBilling,
      registerCompanyForCustomer: index.registerCompanyForCustomer,
      saveBillingAddress: index.saveBillingAddress,
      saveCompanyStoreAddress: index.saveCompanyStoreAddress,
      removeCompanyStoreAddress: index.removeCompanyStoreAddress,
      grantBuyer: index.grantBuyer,
      revokeBuyer: index.revokeBuyer,
      addCompaniesToGroup: index.addCompaniesToGroup,
      removeCompaniesFromGroup: index.removeCompaniesFromGroup,
      updateCompany: index.updateCompany,
      saveCompanyAddress: index.saveCompanyAddress,
    },
    {
      createCompanyWithBilling: 1,
      registerCompanyForCustomer: 1,
      saveBillingAddress: 2,
      saveCompanyStoreAddress: 3,
      removeCompanyStoreAddress: 2,
      grantBuyer: 2,
      revokeBuyer: 2,
      addCompaniesToGroup: 2,
      removeCompaniesFromGroup: 2,
      updateCompany: 2,
      saveCompanyAddress: 3,
    },
  );
});

test("a historical caller Context keeps its transactionManager and messageAggregator; actor travels in the same argument", async () => {
  const { service, sequence, contexts, business } = fixture({
    callerManaged: true,
  });
  const transactionManager = {
    marker: "caller",
    execute: async () => [],
    flush: async () => {},
  };
  const messageAggregator = new MessageAggregator();
  await service.grantBuyer("A", "bob", {
    transactionManager,
    messageAggregator,
    eventGroupId: "grp_1",
    actor: { type: "user", id: "u_9" },
    origin: "import",
  } as any);
  assert.ok(!sequence.includes("begin"), "no nested transaction is opened");
  const [buyerWrite] = contexts;
  assert.equal(buyerWrite.transactionManager, transactionManager);
  assert.equal(buyerWrite.messageAggregator, messageAggregator);
  assert.equal(buyerWrite.eventGroupId, "grp_1");
  const [granted] = business();
  assert.equal(granted.name, B2BEvents.BUYER_GRANTED);
  assert.deepEqual(granted.data.actor, { type: "user", id: "u_9" });
  assert.equal(granted.data.origin, "import");
  // Documented native limit: with a caller-managed transaction the events are
  // delivered when the method returns (before the caller commits), and the
  // caller's aggregator is drained.
  assert.equal(messageAggregator.count(), 0);

  // A plain historical Context without provenance still works: unknown system actor.
  await service.revokeBuyer("A", "bob", { transactionManager } as any);
  assert.equal(contexts.length, 1, "revoke updates, it does not create");
  const revoked = business().at(-1)!;
  assert.equal(revoked.name, B2BEvents.BUYER_REVOKED);
  assert.deepEqual(revoked.data.actor, { type: "system", id: null, unknown: true });
  assert.equal(revoked.data.origin, "system");
});

test("malformed provenance in the Context is ignored, never published", async () => {
  const { service, business } = fixture();
  await service.grantBuyer("A", "carol", {
    actor: { type: "root", id: "x" },
    origin: "hacker",
  } as any);
  const [granted] = business();
  assert.deepEqual(granted.data.actor, { type: "system", id: null, unknown: true });
  assert.equal(granted.data.origin, "system");
});
