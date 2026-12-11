import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Writable } from "node:stream";
import { csv2json } from "json-2-csv";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import {
  customerRelationFields,
  withB2CMembers,
  withScopedCustomerRelations,
} from "../src/lib/native-segmentation";
import {
  exportBatchSize,
  writeScopedCustomerExport,
} from "../src/lib/customer-export";
import {
  buyerSegment,
  listCustomers,
  nativeCustomerSegment,
  retrieveCustomer,
} from "../src/lib/scoped-customer-routes";
import { guardCoreWorkflowMutation } from "../src/lib/workflow-http";

const rawSql = (filters: Record<string, unknown>) => {
  const keys = Object.keys(filters).filter((key) =>
    RawQueryFragment.getKnownFragment(key, false),
  );
  assert.equal(keys.length, 1);
  return String(RawQueryFragment.getKnownFragment(keys[0], false)!.sql);
};

/**
 * Bob is a B2C customer with a personal order and a Buyer with a Company order.
 * Carol is Buyer-only. The fake database evaluates the attribution predicate
 * the way SQL would: `not exists (... b2b_order_context ...)` keeps personal
 * orders, `exists (...)` keeps Company orders.
 */
function database() {
  const customers: Record<string, any> = {
    cus_bob: {
      id: "cus_bob",
      email: "bob@x",
      metadata: { orders: "user value" },
      groups: [{ id: "g1", name: "VIP" }],
    },
    cus_carol: { id: "cus_carol", email: "carol@x", metadata: null, groups: [] },
  };
  const orders = [
    { id: "order_personal", customer_id: "cus_bob", total: 10, company: false },
    { id: "order_company", customer_id: "cus_bob", total: 90, company: true },
    { id: "order_carol", customer_id: "cus_carol", total: 50, company: true },
  ];
  const b2c = ["cus_bob"];
  const groups: Record<string, string[]> = { g1: ["cus_bob", "cus_carol"] };
  const graphs: any[] = [];
  const remote: any[] = [];
  const pick = (row: any, fields: string[]) =>
    fields.includes("*")
      ? { ...row }
      : Object.fromEntries(fields.filter((f) => f in row).map((f) => [f, row[f]]));
  const graph = async (input: any) => {
    graphs.push(input);
    const ids: string[] = [input.filters.id ?? input.filters.customer_id].flat();
    if (input.entity === "customer_group")
      return {
        data: ids.map((id) => ({
          id,
          customers: (groups[id] ?? []).map((c) => ({ id: c })),
        })),
      };
    if (input.entity === "order") {
      const sql = rawSql(input.filters);
      const company = !/^not /.test(sql.trim());
      return {
        data: orders
          .filter((o) => ids.includes(o.customer_id) && o.company === company)
          .map(({ company: _, ...o }) => pick(o, input.fields)),
      };
    }
    const segmented = Object.keys(input.filters).some((key) =>
      RawQueryFragment.getKnownFragment(key, false),
    );
    return {
      data: ids
        .filter((id) => customers[id] && (!segmented || b2c.includes(id)))
        .map((id) => pick(customers[id], input.fields)),
    };
  };
  const remoteQuery = async (query: any) => {
    remote.push(query);
    const args = query.__value.customers.__args;
    const fields: string[] = query.__value.customers.fields;
    const rows = Object.values(customers)
      .filter((c) => !args.filters?.id || [args.filters.id].flat().includes(c.id))
      .map((c) => pick(c, fields));
    return args.take === undefined
      ? rows
      : { rows, metadata: { count: 42, skip: args.skip, take: args.take } };
  };
  return {
    graphs,
    remote,
    scope: {
      resolve: (key: string) =>
        key === "remoteQuery"
          ? remoteQuery
          : key === "b2b_core"
            ? {
                listBuyers: async () => [],
                listCompanies: async () => [],
              }
            : { graph, raw: async () => ({ rows: [] }) },
    } as any,
  };
}

test("customer relation fields split orders and group members only", () => {
  assert.deepEqual(customerRelationFields(["id", "email", "metadata"]), {
    customer: ["id", "email", "metadata"],
  });
  assert.deepEqual(customerRelationFields(["email", "*orders", "metadata"]), {
    customer: ["id", "email", "metadata"],
    orders: ["id", "*"],
    members: undefined,
  });
  assert.deepEqual(
    customerRelationFields(["email", "orders.total", "orders.id", "groups.name"]),
    {
      customer: ["id", "email", "groups.name"],
      orders: ["id", "total"],
      members: undefined,
    },
  );
  assert.deepEqual(
    customerRelationFields(["groups.customers.email", "groups.customers.orders.total"]),
    {
      customer: ["id", "groups.id"],
      orders: undefined,
      members: ["id", "email", "orders.total"],
    },
  );
  // A metadata key named `orders` is user data, never a relation.
  assert.deepEqual(customerRelationFields(["metadata", "metadata.orders"]), {
    customer: ["metadata", "metadata.orders"],
  });
});

test("native customers expand personal orders; Buyers expand Company orders", async () => {
  const db = database();
  const split = customerRelationFields(["id", "email", "metadata", "orders.total"]);
  const customer = (await db.scope.resolve("query").graph({
    entity: "customer",
    fields: split.customer,
    filters: { id: ["cus_bob"] },
  })).data;
  const [native]: any[] = await withScopedCustomerRelations(db.scope, customer, split, {
    type: "personal",
  });
  assert.deepEqual(native, {
    id: "cus_bob",
    email: "bob@x",
    metadata: { orders: "user value" },
    orders: [{ id: "order_personal", total: 10 }],
  });
  const [buyer]: any[] = await withScopedCustomerRelations(db.scope, customer, split, {
    type: "company",
  });
  assert.deepEqual(buyer.orders, [{ id: "order_company", total: 90 }]);
  const orderQuery = db.graphs.find((g) => g.entity === "order");
  assert.deepEqual(orderQuery.filters.customer_id, ["cus_bob"]);
  assert.match(rawSql(orderQuery.filters), /b2b_order_context/);
  // customer_id is read to group orders, returned only when requested.
  assert.ok(orderQuery.fields.includes("customer_id"));
  assert.equal("customer_id" in native.orders[0], false);
  const [all]: any[] = await withScopedCustomerRelations(
    db.scope,
    customer,
    customerRelationFields(["*orders"]),
    { type: "personal" },
  );
  assert.equal(all.orders[0].customer_id, "cus_bob");
  // A customer without a matching order expands an empty list.
  const [carol]: any[] = await withScopedCustomerRelations(
    db.scope,
    [{ id: "cus_carol" }],
    split,
    { type: "personal" },
  );
  assert.deepEqual(carol.orders, []);
});

test("nested group members are B2C customers with personal orders only", async () => {
  const db = database();
  const [group]: any[] = await withB2CMembers(db.scope, [{ id: "g1" }], ["id", "orders.total"]);
  assert.deepEqual(group.customers, [
    { id: "cus_bob", orders: [{ id: "order_personal", total: 10 }] },
  ]);
  const split = customerRelationFields(["id", "groups.name", "groups.customers.email"]);
  const [carol]: any[] = await withScopedCustomerRelations(
    db.scope,
    [{ id: "cus_carol", groups: [{ id: "g1", name: "VIP" }] }],
    split,
    { type: "company" },
  );
  assert.deepEqual(carol.groups, [
    { id: "g1", name: "VIP", customers: [{ id: "cus_bob", email: "bob@x" }] },
  ]);
});

async function call(handler: any, req: any) {
  let body: any;
  let status = 200;
  const headers: Record<string, string> = {};
  const res: any = {
    setHeader: (k: string, v: string) => (headers[k] = v),
    json: (b: any) => (body = b),
    status: (code: number) => {
      status = code;
      return res;
    },
  };
  await handler(req, res);
  return { body, status, headers };
}

test("customer lists keep native count and pagination with scoped orders", async () => {
  const fields = ["id", "email", "metadata", "orders.id", "orders.total"];
  const request = (scope: any) => ({
    scope,
    filterableFields: {},
    queryConfig: { fields, pagination: { skip: 0, take: 20 } },
  });
  const nativeDb = database();
  const native = await call(listCustomers(nativeCustomerSegment), request(nativeDb.scope));
  assert.equal(native.headers["Cache-Control"], "private, no-store");
  assert.equal(native.body.count, 42);
  assert.equal(native.body.offset, 0);
  assert.equal(native.body.limit, 20);
  const bob = native.body.customers.find((c: any) => c.id === "cus_bob");
  assert.deepEqual(bob.orders, [{ id: "order_personal", total: 10 }]);
  assert.deepEqual(bob.metadata, { orders: "user value" });
  // The customer query never selects or filters on orders.
  assert.doesNotMatch(JSON.stringify(nativeDb.remote[0]), /orders/);

  const buyerDb = database();
  const buyers = await call(listCustomers(buyerSegment), request(buyerDb.scope));
  assert.equal(buyers.body.count, 42);
  const buyerBob = buyers.body.customers.find((c: any) => c.id === "cus_bob");
  assert.deepEqual(buyerBob.orders, [{ id: "order_company", total: 90 }]);
  // The Buyer segment is a SQL predicate on the customer query.
  const args = buyerDb.remote[0].__value.customers.__args;
  assert.match(rawSql(args.filters), /b2b_buyer/);
  assert.match(rawSql(args.filters), /buyer\.active = true/);
});

test("customer detail answers native 404 and scoped orders", async () => {
  const db = database();
  db.scope.resolve = ((resolve) => (key: string) =>
    key === "remoteQuery"
      ? async (query: any) => {
          const id = query.__value.customer.__args.filters.id;
          return id === "cus_bob" ? [{ id, email: "bob@x" }] : [];
        }
      : resolve(key))(db.scope.resolve);
  const read = (segment: any, id: string) =>
    call(retrieveCustomer(segment), {
      scope: db.scope,
      params: { id },
      queryConfig: { fields: ["id", "email", "orders.id"] },
    });
  const native = await read(nativeCustomerSegment, "cus_bob");
  assert.deepEqual(native.body.customer, {
    id: "cus_bob",
    email: "bob@x",
    orders: [{ id: "order_personal" }],
  });
  const buyer = await read(buyerSegment, "cus_bob");
  assert.deepEqual(buyer.body.customer.orders, [{ id: "order_company" }]);
  await assert.rejects(
    read(nativeCustomerSegment, "cus_missing"),
    (error: any) =>
      error.type === "not_found" && error.message === "Customer with id: cus_missing not found",
  );
});

test("the generic workflow runner cannot run the scoped customer export", () => {
  assert.throws(
    () =>
      guardCoreWorkflowMutation(
        { originalUrl: "/admin/workflows-executions/b2b-export-scoped-customers/run" } as any,
        {} as any,
        () => {},
      ),
    /dedicated B2B/,
  );
});

/** File Module double: collects the uploaded bytes, records deletions. */
function fileScope(db: ReturnType<typeof database>, { failAt }: { failAt?: number } = {}) {
  const chunks: string[] = [];
  const deleted: string[] = [];
  let writes = 0;
  return {
    chunks,
    deleted,
    scope: {
      resolve: (key: string) =>
        key === "file"
          ? {
              getUploadStream: async () => {
                let settle!: (value: unknown) => void;
                let fail!: (error: unknown) => void;
                const promise = new Promise((resolve, reject) => {
                  settle = resolve;
                  fail = reject;
                });
                promise.catch(() => {});
                const writeStream = new Writable({
                  write(chunk, _encoding, done) {
                    writes += 1;
                    if (writes === failAt) return done(Error("provider failed"));
                    chunks.push(String(chunk));
                    done();
                  },
                  final(done) {
                    settle({});
                    done();
                  },
                });
                writeStream.on("error", fail);
                return { writeStream, promise, fileKey: "file_1" };
              },
              deleteFiles: async (id: string) => void deleted.push(id),
            }
          : db.scope.resolve(key),
    } as any,
  };
}

test("customer export writes native JSON with personal orders only", async () => {
  const db = database();
  const files = fileScope(db);
  const result = await writeScopedCustomerExport(
    { customer_ids: ["cus_bob"], format: "json", additional_data: { cus_bob: { vip: true } } },
    { container: files.scope },
  );
  assert.equal(result.output.id, "file_1");
  assert.match(result.output.filename, /-customer-exports\.json$/);
  const records = JSON.parse(files.chunks.join(""));
  assert.equal(records.length, 1);
  assert.deepEqual(
    records[0].orders.map((o: any) => o.id),
    ["order_personal"],
  );
  assert.deepEqual(records[0].metadata, { orders: "user value" });
  assert.equal(records[0].vip, true);
  assert.deepEqual(files.deleted, []);
});

test("customer export writes CSV without Company orders", async () => {
  const db = database();
  const files = fileScope(db);
  await writeScopedCustomerExport(
    { customer_ids: ["cus_bob", "cus_carol"], format: "csv", batch_size: 1 },
    { container: files.scope },
  );
  const csv = files.chunks.join("");
  assert.match(csv.split("\n")[0], /email/);
  assert.match(csv, /order_personal/);
  assert.doesNotMatch(csv, /order_company|order_carol/);
});

test("customer export deletes the file when the provider fails", async () => {
  const db = database();
  const files = fileScope(db, { failAt: 2 });
  await assert.rejects(
    writeScopedCustomerExport(
      { customer_ids: ["cus_bob", "cus_carol"], format: "json", batch_size: 1 },
      { container: files.scope },
    ),
    /provider failed/,
  );
  assert.deepEqual(files.deleted, ["file_1"]);
});

test("customer export batch size follows native parsing and refuses non-positive sizes", () => {
  assert.equal(exportBatchSize(undefined, 50), 50);
  assert.equal(exportBatchSize("abc", 50), 50);
  assert.equal(exportBatchSize("25", 50), 25);
  assert.equal(exportBatchSize(10000, 50), 100);
  assert.throws(() => exportBatchSize(0, 50), (error: any) => error.type === "invalid_data");
});

for (const batchSize of [1, 2, 100]) {
  test(`CSV preserves disjoint nested and hook fields across pages of ${batchSize}`, async () => {
    const db = database();
    const resolve = db.scope.resolve;
    const rows = [
      { id: "cus_a", email: "a@x", metadata: { alpha: "A,quoted\nvalue" }, addresses: [{ city: "Paris" }], groups: [] },
      { id: "cus_b", email: "b@x", metadata: { beta: "B" }, addresses: [{ city: "Rome" }, { city: "Oslo" }], groups: [{ id: "g2", name: "Two" }] },
      { id: "cus_c", email: "c@x", metadata: null, addresses: [], groups: [], custom_selected: { late: true } },
    ];
    const orders = [
      { id: "oa", customer_id: "cus_a" },
      { id: "ob1", customer_id: "cus_b" },
      { id: "ob2", customer_id: "cus_b" },
    ];
    const pageLengths: number[] = [];
    db.scope.resolve = (key: string) => key === "query" ? {
      graph: async ({ entity, filters }: any) => {
        if (entity === "customer") {
          if (pageLengths.length) assert.ok(files.chunks.length > 0, "previous page must reach the upload before querying the next");
          pageLengths.push(filters.id.length);
          return { data: rows.filter((row) => filters.id.includes(row.id)) };
        }
        rawSql(filters); // Still requires the personal-order predicate.
        return { data: orders.filter((row) => filters.customer_id.includes(row.customer_id)) };
      },
    } : resolve(key);
    const files = fileScope(db);
    await writeScopedCustomerExport({
      customer_ids: rows.map((row) => row.id), format: "csv", batch_size: batchSize, select: ["custom_selected"],
      additional_data: { cus_a: { first_hook: { private: "one" } }, cus_b: { second_hook: ["two", "three"] } },
    }, { container: files.scope });
    const parsed: any[] = csv2json(files.chunks.join(""));
    assert.equal(parsed.length, 3);
    assert.deepEqual(parsed[1].metadata, { beta: "B" });
    for (const [index, actual] of parsed.entries()) {
      assert.equal(actual.id, rows[index].id);
      assert.equal(actual.email, rows[index].email);
      assert.deepEqual(actual.metadata, rows[index].metadata ?? "");
      assert.deepEqual(actual.addresses, rows[index].addresses);
      assert.deepEqual(actual.groups, rows[index].groups);
      assert.deepEqual(actual.orders.map((order: any) => order.id), orders.filter((order) => order.customer_id === actual.id).map((order) => order.id));
    }
    assert.deepEqual(parsed[0].additional_fields, { first_hook: { private: "one" } });
    assert.deepEqual(parsed[1].additional_fields, { second_hook: ["two", "three"] });
    assert.deepEqual(parsed[2].additional_fields, { custom_selected: { late: true } });
    assert.ok(pageLengths.every((length) => length <= Math.min(batchSize, 100)));
  });
}

test("Buyer directory active membership predicate is applied before native count and pagination", async () => {
  const rows = [
    { id: "registered", email: "registered@example.test", has_account: true, active: true },
    { id: "guest", email: "guest@example.test", has_account: false, active: true },
    { id: "inactive", email: "inactive@example.test", has_account: false, active: false },
  ];
  let args: any;
  const scope: any = { resolve: (key: string) => key === "remoteQuery" ? async (query: any) => {
    args = query.__value.customers.__args;
    assert.match(rawSql(args.filters), /buyer\.active = true/);
    const active = rows.filter(row => row.active && row.has_account === args.filters.has_account);
    return { rows: active.slice(args.skip, args.skip + args.take).map(({ active: _, ...customer }) => customer), metadata: { count: active.length, skip: args.skip, take: args.take } };
  } : { listBuyers: async () => [], listCompanies: async () => [], raw: async () => ({ rows: [] }) } };
  const result = await call(listCustomers(buyerSegment), { scope, filterableFields: { has_account: false }, queryConfig: { fields: ["id", "email", "has_account"], pagination: { skip: 0, take: 1 } } });
  assert.equal(args.filters.has_account, false);
  assert.equal(result.body.count, 1); assert.equal(result.body.offset, 0);
  assert.deepEqual(result.body.customers, [{ id: "guest", email: "guest@example.test", has_account: false, b2b_companies: [], b2b_lifecycle: "not_invited" }]);
});
