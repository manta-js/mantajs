import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import B2BCoreService from "../src/modules/b2b-core/service.ts";

function fixture(fail = false, existing = false) {
  let service: B2BCoreService;
  const sequence: string[] = [];
  const emit = (
    className: string,
    id: string,
    context: any,
    action = "afterCreate",
  ) => {
    assert.ok("interceptEntityMutationEvents" in service);
    const intercept = service.interceptEntityMutationEvents;
    assert.equal(typeof intercept, "function");
    (intercept as (...args: unknown[]) => void).call(
      service,
      action as any,
      { meta: { className }, entity: { id } } as any,
      context,
    );
  };
  const container: any = {
    baseRepository: {
      getFreshManager: () => ({}),
      serialize: async (value: any) => value,
      transaction: async (callback: any) => {
        sequence.push("begin");
        const result = await callback({ execute: async () => [] });
        sequence.push("commit");
        return result;
      },
    },
    event_bus: {
      emit: async (events: any[]) => {
        assert.equal(sequence.at(-1), "commit");
        sequence.push(...events.map((event) => event.name));
      },
    },
    b2bCompanyService: {
      create: async (rows: any[], context: any) => {
        emit("B2bCompany", "company", context);
        return [{ id: "company", ...rows[0] }];
      },
    },
    b2bCompanyAddressService: {
      list: async () => (existing ? [{ id: "billing" }] : []),
      update: async (rows: any[], context: any) => {
        emit("B2bCompanyAddress", "billing", context, "afterUpdate");
        return [{ id: "billing", ...rows[0].data }];
      },
      create: async (rows: any[], context: any) => {
        if (fail) throw new Error("rollback");
        emit("B2bCompanyAddress", "billing", context);
        return [{ id: "billing", ...rows[0] }];
      },
    },
  };
  service = new B2BCoreService(container, { commerce: { mode: "mixed" } });
  return { service, sequence };
}

test("company plus billing emits native events after committing the complete transaction", async () => {
  const { service, sequence } = fixture();
  const company = await service.createCompanyWithBilling({
    name: "Atelier",
    billing_address: { city: "Paris" },
  });
  assert.equal(company.id, "company");
  assert.deepEqual(sequence, [
    "begin",
    "commit",
    "b2b_core.b2b-company.created",
    "b2b_core.b2b-company-address.created",
    "b2b.company.created",
  ]);
});

test("rollback of company billing emits no search ingestion event", async () => {
  const { service, sequence } = fixture(true);
  await assert.rejects(
    service.createCompanyWithBilling({
      name: "Atelier",
      billing_address: { city: "Paris" },
    }),
    /rollback/,
  );
  assert.deepEqual(sequence, ["begin"]);
});

test("billing upsert emits only after billing transaction commits", async () => {
  const { service, sequence } = fixture();
  await service.saveBillingAddress("company", { city: "Paris" });
  assert.deepEqual(sequence, [
    "begin",
    "commit",
    "b2b_core.b2b-company-address.created",
    "b2b.company_address.created",
  ]);
});

test("editing existing billing waits for commit before native event delivery", async () => {
  const { service, sequence } = fixture(false, true);
  const address = await service.saveBillingAddress("company", { city: "Lyon" });
  assert.equal(address.city, "Lyon");
  assert.deepEqual(sequence, [
    "begin",
    "commit",
    "b2b_core.b2b-company-address.updated",
    "b2b.company_address.updated",
  ]);
});
