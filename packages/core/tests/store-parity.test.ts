import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assertCartPaymentSession,
  requireActiveTransferTarget,
  createReturn,
  taxes,
  updatePaymentSession,
} from "../src/lib/store-parity";

const paymentCart = {
  payment_collection: {
    id: "pc_A",
    payment_sessions: [{ id: "session_A" }],
  },
};
test("payment sessions must belong to the validated cart and optional collection", () => {
  assert.equal(
    assertCartPaymentSession(paymentCart, "session_A", "pc_A").id,
    "pc_A",
  );
  assert.throws(
    () => assertCartPaymentSession(paymentCart, "session_B"),
    /Payment session/,
  );
  assert.throws(
    () => assertCartPaymentSession(paymentCart, "session_A", "pc_B"),
    /Payment session/,
  );
  assert.throws(
    () => assertCartPaymentSession({}, "session_A"),
    /Payment session/,
  );
});
function request(active = true, customerId: string | undefined = "actor") {
  const service = {
    retrieveCompany: async () => ({ id: "company_A", status: "active" }),
    listBuyers: async ({ customer_id }: any) =>
      active && customer_id === "target"
        ? [{ company_id: "company_A", customer_id, active: true, role: "member" }]
        : [],
  };
  return {
    headers: { "x-manta-company-id": "company_A" },
    params: {
      order_id: "order_A",
      cart_id: "cart_A",
      session_id: "session_A",
    },
    body: {},
    auth_context: { actor_id: customerId },
    scope: {
      resolve: (name: string) =>
        name === "b2b_core"
          ? service
          : name === "customer"
            ? { retrieveCustomer: async (id: string) => ({ id }) }
            : {
                graph: async () => ({
                  data: [
                    {
                      change_type: "transfer",
                      actions: [
                        { action: "TRANSFER_CUSTOMER", reference_id: "target" },
                      ],
                    },
                  ],
                }),
              },
    },
  } as any;
}
test("a transfer token cannot bring an order contact to a revoked company target", async () => {
  await requireActiveTransferTarget(request());
  await assert.rejects(
    requireActiveTransferTarget(request(false)),
    /Company access/,
  );
});
test("all cart mutation adapters reject revoked actors before running workflows", async () => {
  await assert.rejects(taxes(request(false), {} as any), /Company access/);
  const req = request(false);
  req.body = { client_data: {} };
  await assert.rejects(updatePaymentSession(req, {} as any), /Company access/);
});
test("Company returns require a current authenticated actor even for a known order ID", async () => {
  const req = request(false);
  req.auth_context = {};
  req.body = {
    order_id: "order_A",
    items: [{ id: "item_A", quantity: 1 }],
    return_shipping: { option_id: "return_shipping" },
  };
  await assert.rejects(createReturn(req, {} as any), /Sign in/);
  req.auth_context = { actor_id: "revoked" };
  await assert.rejects(createReturn(req, {} as any), /Company access/);
});

import {
  projectCompanyAddress,
  companyAddress,
  createCompanyAddress,
} from "../src/lib/store-parity";
test("Company addresses project native labels, metadata and dual-purpose defaults without fake Customers", () => {
  const address = projectCompanyAddress(
    {},
    {
      id: "billing_A",
      company_id: "company_A",
      kind: "billing",
      label: "Head office",
      metadata: { delivery: "rear door" },
      is_default_shipping: true,
    },
  );
  assert.equal(address.address_name, "Head office");
  assert.equal(address.is_default_billing, true);
  assert.equal(address.is_default_shipping, true);
  assert.deepEqual(address.metadata, { delivery: "rear door" });
  assert.equal(address.customer_id, undefined);
});
test("Company address mutation is denied to revoked members", async () => {
  await assert.rejects(
    createCompanyAddress(request(false), {} as any),
    /Company access/,
  );
  await assert.rejects(
    companyAddress(request(false), {} as any),
    /Company access/,
  );
});

import B2BCoreService from "../src/modules/b2b-core/service";
function addressServiceFixture() {
  const sequence: string[] = [];
  const rows: any[] = [
    {
      id: "old_default",
      company_id: "company_A",
      kind: "shipping",
      is_default_shipping: true,
    },
  ];
  const persistedDefaults = new Map(
    rows.map((row) => [row.id, row.is_default_shipping]),
  );
  const container: any = {
    baseRepository: {
      getFreshManager: () => ({}),
      serialize: async (value: any) => value,
      transaction: async (callback: any) => {
        sequence.push("begin");
        const result = await callback({
          execute: async (sql: string) => {
            sequence.push(
              sql.includes("pg_advisory") ? "address-lock" : "company-lock",
            );
            return [];
          },
          flush: async () => {
            sequence.push("flush");
            for (const row of rows)
              persistedDefaults.set(row.id, row.is_default_shipping);
          },
        });
        sequence.push("commit");
        return result;
      },
    },
    event_bus: { emit: async () => {} },
    b2bCompanyService: { list: async () => [{ id: "company_A", status: "active" }] },
    b2bBuyerService: { list: async () => [{ role: "admin", active: true }] },
    b2bCompanyAddressService: {
      list: async (filters: any) =>
        rows.filter((row) =>
          Object.entries(filters).every(([key, value]) => row[key] === value),
        ),
      create: async (data: any[]) => {
        sequence.push("create");
        if (
          data.some((row) => row.is_default_shipping) &&
          [...persistedDefaults.values()].some(Boolean)
        )
          throw new Error(
            "partial unique Company default index: previous update has not flushed",
          );
        const created = data.map((value, i) => ({
          id: `created_${i}`,
          ...value,
        }));
        rows.push(...created);
        return created;
      },
      update: async (data: any[]) => {
        sequence.push("update");
        return data.map(({ selector, data }) => {
          const row = rows.find((row) => row.id === selector.id);
          Object.assign(row, data);
          return row;
        });
      },
      softDelete: async () => {
        sequence.push("delete");
      },
    },
  };
  return { service: new B2BCoreService(container, { commerce: { mode: "mixed" } }), sequence, rows };
}
test("default shipping replacement clears the old default before creating within one Company-locked transaction", async () => {
  const { service, rows, sequence } = addressServiceFixture();
  const address = await service.saveCompanyStoreAddress("company_A", {
    kind: "billing",
    is_default_shipping: true,
    label: "Dual default",
    metadata: { door: "rear" },
  }, undefined, { origin: "store", actor: { type: "customer", id: "admin" } });
  assert.deepEqual(sequence, [
    "begin",
    "address-lock",
    "company-lock",
    "update",
    "flush",
    "create",
    "commit",
  ]);
  assert.equal(rows.filter((row) => row.is_default_shipping).length, 1);
  assert.deepEqual(address.metadata, { door: "rear" });
});
test("transactional address writer scopes IDs by Company and preserves singleton billing deletion rule", async () => {
  const { service, rows } = addressServiceFixture();
  await assert.rejects(
    service.saveCompanyStoreAddress(
      "company_A",
      { city: "Lyon" },
      "foreign_address",
    ),
    /Address not found/,
  );
  rows.push({ id: "billing_A", kind: "billing", company_id: "company_A" });
  await assert.rejects(
    service.removeCompanyStoreAddress("company_A", "billing_A"),
    /billing address/,
  );
  await assert.rejects(
    service.removeCompanyStoreAddress("company_A", "foreign_address"),
    /Address not found/,
  );
});

import {
  attachCartCustomer,
  createPaymentCollection,
  calculateShippingOption,
} from "../src/lib/store-parity";
test("cart customer, collection and shipping calculation adapters deny revoked Company actors", async () => {
  await assert.rejects(
    attachCartCustomer(request(false), {} as any),
    /Company access/,
  );
  await assert.rejects(
    createPaymentCollection(request(false), {} as any),
    /Company access/,
  );
  await assert.rejects(
    calculateShippingOption(request(false), {} as any),
    /Company access/,
  );
});
test("native cart contact transfer cannot accept a customer supplied by the browser", async () => {
  const req = request();
  req.body = { customer_id: "forged_person" };
  await assert.rejects(attachCartCustomer(req, {} as any), /Unrecognized key/);
});
