import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { Writable } from "node:stream";
import { createRequire } from "node:module";
import { asValue } from "@medusajs/framework/awilix";
import { Client } from "@medusajs/framework/pg";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { getOrdersListWorkflow } from "@medusajs/medusa/core-flows";
import { restrictNativeOrderList } from "../../src/lib/order-segmentation";
import {
  enrichCompanyCounts,
  companyFilterOptions,
} from "../../src/lib/company-directory";
import {
  selectCompanyOrders,
  selectCompanyCarts,
} from "../../src/steps/company-resources";
import { writeScopedOrderExport } from "../../src/lib/order-export";

/** Explicit performance baselines may be normalized or historical checkouts.
 * Current sources always use packages/core; only the supplied baseline root
 * may retain the legacy package directory. Never redirect a baseline to current.
 */
function loadBaselineModule(relative: string) {
  const root = process.env.CORE_PERF_BASELINE_ROOT;
  assert.ok(root, "CORE_PERF_BASELINE_ROOT is required to load a baseline");
  const layout = existsSync(path.join(root, "packages", "core", "src"))
    ? "core"
    : "b2b-core";
  const filename = path.join(root, "packages", layout, "src", relative);
  assert.ok(existsSync(filename), `Baseline module not found: ${relative}`);
  return createRequire(__filename)(filename);
}

/** Run with `medusa exec` against a newly migrated disposable database. */
export default async function orderSelectionProof({ container }: any) {
  const target = new URL(process.env.DATABASE_URL!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/medusa_core_perf");
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const query = container.resolve(ContainerRegistrationKeys.QUERY);
  const report: any = {
    started_at: new Date().toISOString(),
    database: "Disposable medusa_core_perf on runner-private loopback",
    checks: [],
    benchmarks: [],
    protocol: {
      samples: process.env.CORE_PERF_BENCHMARK === "candidate" ? 10 : 20,
      warmups: 3,
      state: "warm cache",
      instrumentation: "same pg.Client.query wrapper before and after",
      p95: "nearest rank",
      volumes:
        process.env.CORE_PERF_BENCHMARK === "candidate"
          ? [100000]
          : [100, 10000, 100000],
    },
  };
  let statements = 0;
  const originalQuery = Client.prototype.query;
  (Client.prototype as any).query = function (...args: any[]) {
    statements++;
    return (originalQuery as any).apply(this, args);
  };
  try {
    await db.raw(`insert into b2b_company (id,name,slug,currency_code) values
      ('bcomp_perf_a','Performance A','performance-a','eur'),
      ('bcomp_perf_b','Performance B','performance-b','usd')`);
    await db.raw(`insert into b2b_buyer (id,company_id,customer_id,active,deleted_at) values
      ('buyer_active','bcomp_perf_a','customer_a',true,null),
      ('buyer_revoked','bcomp_perf_a','customer_b',false,null),
      ('buyer_deleted','bcomp_perf_a','customer_c',true,now())`);
    await db.raw(`insert into b2b_company_address (id,company_id,kind,label,address_1,city,postal_code,country_code,deleted_at) values
      ('addr_a','bcomp_perf_a','billing','Billing','1 test','Paris','75000','fr',null),
      ('addr_b','bcomp_perf_b','billing','Billing','2 test','London','00000','gb',now())`);
    // Native rows are seeded directly so a large attributed history can be
    // exercised without spending the benchmark on checkout fixture creation.
    await db.raw(`insert into "order" (id,status,currency_code,is_draft_order,email,created_at,deleted_at) values
      ('order_personal','pending','eur',false,'personal@example.test','2026-01-01',null),
      ('order_foreign','pending','usd',false,'foreign@example.test','2026-01-01',null),
      ('order_draft','draft','eur',true,'draft@example.test','2026-01-01',null),
      ('order_canceled','canceled','eur',false,'canceled@example.test','2026-01-01',null),
      ('order_deleted','pending','eur',false,'deleted@example.test','2026-01-01',now()),
      ('order_old_context','pending','eur',false,'old@example.test','2026-01-01',null)`);
    await db.raw(`insert into b2b_order_context (id,company_id,order_id,snapshot,deleted_at) values
      ('ctx_foreign','bcomp_perf_b','order_foreign','{"company":{"name":"Historical B"}}',null),
      ('ctx_draft','bcomp_perf_a','order_draft','{}',null),
      ('ctx_canceled','bcomp_perf_a','order_canceled','{}',null),
      ('ctx_deleted_order','bcomp_perf_a','order_deleted','{}',null),
      ('ctx_deleted','bcomp_perf_a','order_old_context','{}',now())`);

    async function fill(size: number) {
      await db.raw(
        "delete from b2b_order_context where id like 'ctx_volume_%'",
      );
      await db.raw("delete from \"order\" where id like 'order_volume_%'");
      await db.raw(
        `insert into "order" (id,status,currency_code,email,created_at)
        select 'order_volume_' || lpad(i::text,8,'0'),'pending','eur',
        'volume@example.test','2026-01-02'::timestamptz + i*interval '1 second'
        from generate_series(1,?::int) i`,
        [size],
      );
      await db.raw(
        `insert into b2b_order_context (id,company_id,order_id,snapshot)
        select 'ctx_volume_' || lpad(i::text,8,'0'),'bcomp_perf_a',
        'order_volume_' || lpad(i::text,8,'0'),'{"company":{"name":"Historical A"}}'::jsonb
        from generate_series(1,?::int) i`,
        [size],
      );
      await db.raw('analyze "order"');
      await db.raw("analyze b2b_order_context");
    }
    async function nativePersonal(restriction = restrictNativeOrderList) {
      const request: any = {
        method: "GET",
        scope: container,
        filterableFields: { status: ["pending"] },
      };
      await restriction(
        request,
        { setHeader() {} } as any,
        (() => undefined) as any,
      );
      const { result } = await getOrdersListWorkflow(container).run({
        input: {
          fields: ["id", "status"],
          variables: {
            filters: request.filterableFields,
            skip: 0,
            take: 20,
            order: { id: "ASC" },
          },
        },
      });
      return result as any;
    }
    await fill(103);
    const personal = await nativePersonal();
    assert.deepEqual(
      personal.rows.map((o: any) => o.id),
      ["order_old_context", "order_personal"],
    );
    assert.equal(personal.metadata.count, 2);
    const company = await selectCompanyOrders(
      container,
      "bcomp_perf_a",
      { limit: 10, offset: 100, order: "id", status: "pending" },
      ["id", "status"],
    );
    assert.equal(company.count, 103);
    assert.equal(company.orders.length, 3);
    assert.equal(company.orders[0].id, "order_volume_00000101");
    assert.equal(company.orders[0].company.name, "Historical A");
    const denied = await selectCompanyOrders(
      container,
      "bcomp_perf_a",
      { limit: 10 },
      ["id"],
      { id: ["order_foreign"] },
    );
    assert.equal(denied.count, 0);
    const injected = await selectCompanyOrders(
      container,
      "bcomp_perf_a' OR true --",
      { limit: 10 },
      ["id"],
    );
    assert.equal(injected.count, 0);
    const canceled = await selectCompanyOrders(
      container,
      "bcomp_perf_a",
      { status: "canceled" },
      ["id", "status"],
    );
    assert.equal(canceled.count, 1);
    assert.equal(canceled.orders[0].id, "order_canceled");
    const counts = await enrichCompanyCounts(db, [
      { id: "bcomp_perf_a" },
      { id: "bcomp_perf_b" },
    ]);
    assert.equal(counts[0].buyer_count, 1);
    assert.equal("sales_representative_count" in counts[0], false);
    assert.equal(counts[0].order_count, 103);
    assert.equal(counts[1].order_count, 1);
    let options: any;
    await companyFilterOptions(
      { scope: container },
      {
        json: (value: unknown) => {
          options = value;
        },
      },
    );
    assert.deepEqual(options, {
      countries: ["fr"],
      cities: ["Paris"],
      currencies: ["eur", "usd"],
    });
    report.checks.push(
      "Native getOrdersListWorkflow count/pagination with personal NOT EXISTS and deleted attribution",
      "Company count/filter/order/offset/foreign intersection/snapshot/canceled behavior",
      "SQL counts exclude drafts/canceled/deleted orders/inactive/deleted memberships",
      "Filter options exclude deleted billing but preserve currency without billing",
    );

    await db.raw(`insert into cart (id,currency_code,completed_at,created_at)
      select 'cart_volume_' || lpad(i::text,5,'0'),'eur',
      case when i <= 2 then null else now() end,'2026-01-01'::timestamptz + i*interval '1 second'
      from generate_series(1,3000) i`);
    await db.raw(`insert into b2b_cart_context (id,company_id,cart_id,customer_id)
      select 'cart_ctx_' || lpad(i::text,5,'0'),'bcomp_perf_a',
      'cart_volume_' || lpad(i::text,5,'0'),'customer_a' from generate_series(1,3000) i`);
    await db.raw(`insert into cart (id,currency_code,deleted_at) values
      ('cart_foreign','usd',null),('cart_deleted_context','eur',null),('cart_deleted_native','eur',now())`);
    await db.raw(`insert into b2b_cart_context (id,company_id,cart_id,customer_id,deleted_at) values
      ('cart_ctx_foreign','bcomp_perf_b','cart_foreign','customer_b',null),
      ('cart_ctx_deleted','bcomp_perf_a','cart_deleted_context','customer_a',now()),
      ('cart_ctx_native_deleted','bcomp_perf_a','cart_deleted_native','customer_a',null)`);
    let cartAttributionRowsRead = 0;
    const cartScope = container.createScope();
    const coreService = container.resolve("b2b_core");
    cartScope.register({
      b2b_core: asValue(
        new Proxy(coreService, {
          get(target, property) {
            if (property === "listCartContexts")
              return async (...args: unknown[]) => {
                const contexts = await target.listCartContexts(...args);
                cartAttributionRowsRead += contexts.length;
                return contexts;
              };
            return Reflect.get(target, property);
          },
        }),
      ),
    });
    // The explicit baseline resolver supports normalized and legacy layouts.
    let oldCartAttributionRowsRead: number | null = null;
    if (process.env.CORE_PERF_BASELINE_ROOT) {
      const legacy = loadBaselineModule("steps/company-resources.ts");
      await legacy.selectCompanyCarts(cartScope, "bcomp_perf_a", {
        limit: 1,
        offset: 1,
      });
      oldCartAttributionRowsRead = cartAttributionRowsRead;
      assert.ok(oldCartAttributionRowsRead >= 3000);
    }
    cartAttributionRowsRead = 0;
    statements = 0;
    const activeCarts = await selectCompanyCarts(cartScope, "bcomp_perf_a", {
      limit: 1,
      offset: 1,
    });
    assert.equal(cartAttributionRowsRead, 0);
    const cartStatements = statements;
    assert.equal(activeCarts.count, 2);
    assert.equal(activeCarts.carts.length, 1);
    assert.equal(activeCarts.carts[0].id, "cart_volume_00001");
    assert.ok(
      cartStatements < 30,
      "Active cart page must not fetch historical attribution pages",
    );
    const completedCarts = await selectCompanyCarts(container, "bcomp_perf_a", {
      completed: "true",
      limit: 1,
    });
    assert.equal(completedCarts.count, 2998);
    const allCarts = await selectCompanyCarts(container, "bcomp_perf_a", {
      completed: "all",
      limit: 1,
    });
    assert.equal(allCarts.count, 3000);
    const foreignCart = await selectCompanyCarts(
      container,
      "bcomp_perf_a",
      {},
      { id: "cart_foreign" },
    );
    assert.equal(foreignCart.count, 0);
    const companyBCarts = await selectCompanyCarts(container, "bcomp_perf_b");
    assert.equal(companyBCarts.count, 1);
    assert.equal(companyBCarts.carts[0].id, "cart_foreign");
    const injectedCartScope = await selectCompanyCarts(
      container,
      "bcomp_perf_a' OR true --",
    );
    assert.equal(injectedCartScope.count, 0);
    report.checks.push(
      "Native Cart findAndCount with 3000 contexts/2 active, completed/all/count/page, two Companies, softdelete and native-filter intersection",
    );
    report.cart_selection = {
      historical_contexts: 3000,
      active: 2,
      native_sql_statements_for_page: cartStatements,
      old_attribution_rows_read: oldCartAttributionRowsRead,
      new_attribution_rows_read: cartAttributionRowsRead,
    };

    // Native workflow and database are real; file stream faults are injected in
    // a scoped fixture provider to prove retry reconstructs every page filter.
    let csv = "";
    let deleted = 0;
    let injectFailure = false;
    let injectAsyncFailure = false;
    const file = {
      getUploadStream: async () => {
        csv = "";
        let chunks = 0;
        const writeStream = new Writable({
          write(chunk, _encoding, callback) {
            chunks++;
            if (injectFailure && chunks === 2)
              callback(new Error("Injected second-page upload fault"));
            else {
              csv += chunk.toString();
              callback();
              if (injectAsyncFailure && chunks === 1)
                process.nextTick(() =>
                  writeStream.destroy(
                    new Error("Injected asynchronous upload fault"),
                  ),
                );
            }
          },
        });
        const promise = new Promise((resolve, reject) => {
          writeStream.on("finish", () => resolve({}));
          writeStream.on("error", reject);
        });
        return { writeStream, promise, fileKey: "synthetic-order-export" };
      },
      deleteFiles: async () => {
        deleted++;
      },
    };
    const exportScope = container.createScope();
    exportScope.register({ [Modules.FILE]: asValue(file) });
    const durableInput = JSON.stringify({
      select: ["id", "status"],
      filter: { status: "pending" },
      attribution: { type: "company", company_id: "bcomp_perf_a" },
      batch_size: 50,
    });
    injectFailure = true;
    await assert.rejects(
      writeScopedOrderExport(JSON.parse(durableInput), {
        container: exportScope,
      }),
      /Injected second-page upload fault/,
    );
    assert.equal(deleted, 1);
    injectFailure = false;
    injectAsyncFailure = true;
    await assert.rejects(
      writeScopedOrderExport(JSON.parse(durableInput), {
        container: exportScope,
      }),
      /Injected asynchronous upload fault/,
    );
    assert.equal(deleted, 2);
    injectAsyncFailure = false;
    await writeScopedOrderExport(JSON.parse(durableInput), {
      container: exportScope,
    });
    const exported = csv.split("\n");
    assert.equal(exported.length, 104);
    assert.equal(
      exported.filter((row) => row.startsWith("Order_ID,")).length,
      1,
    );
    assert.ok(csv.includes("order_volume_00000103"));
    assert.ok(!csv.includes("order_personal"));
    assert.ok(!csv.includes("order_foreign"));
    await writeScopedOrderExport(
      { ...JSON.parse(durableInput), attribution: { type: "personal" } },
      { container: exportScope },
    );
    assert.ok(csv.includes("order_personal"));
    assert.ok(csv.includes("order_old_context"));
    assert.ok(!csv.includes("order_volume_"));
    report.checks.push(
      "Three-page CSV exact Company/personal segmentation, one header, final row",
      "Serialized scope replay after second-page file fault, partial file cleanup, fresh ORM predicates per page",
    );

    async function bounded<T>(work: Promise<T>, label: string): Promise<T> {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          work,
          new Promise<never>((_resolve, reject) => {
            timeout = setTimeout(
              () => reject(new Error(`Timed out: ${label}`)),
              1000,
            );
          }),
        ]);
      } finally {
        clearTimeout(timeout);
      }
    }
    async function independentUpload(
      mode: "reject" | "close" | "early-success",
    ) {
      let resolveUpload!: (value: unknown) => void;
      let rejectUpload!: (error: Error) => void;
      const providerPromise = new Promise((resolve, reject) => {
        resolveUpload = resolve;
        rejectUpload = reject;
      });
      const callbacks: ((error?: Error | null) => void)[] = [];
      let writes = 0;
      let cleanupCalls = 0;
      const stream = new Writable({
        highWaterMark: 1,
        write(_chunk, _encoding, callback) {
          if (mode === "reject")
            setImmediate(() =>
              rejectUpload(new Error("Independent upload rejected")),
            );
          else if (mode === "close") setImmediate(() => stream.destroy());
          else {
            resolveUpload({});
            callbacks.push(callback);
          }
          // Deliberately hold the write callback: write() returns false and
          // the provider promise is independent of stream errors/closure.
        },
      });
      const originalWrite = stream.write;
      stream.write = function (
        this: Writable,
        ...args: Parameters<typeof originalWrite>
      ) {
        writes++;
        return Reflect.apply(originalWrite, this, args);
      } as typeof stream.write;
      const scope = container.createScope();
      scope.register({
        [Modules.FILE]: asValue({
          getUploadStream: async () => ({
            writeStream: stream,
            promise: providerPromise,
            fileKey: "independent-upload",
          }),
          deleteFiles: async () => {
            cleanupCalls++;
          },
        }),
      });
      let settled = false;
      const work = writeScopedOrderExport(JSON.parse(durableInput), {
        container: scope,
      });
      work.then(
        () => {
          settled = true;
        },
        () => {
          settled = true;
        },
      );
      try {
        if (mode !== "early-success") {
          await assert.rejects(
            bounded(work, mode),
            mode === "reject"
              ? /Independent upload rejected/
              : /[Pp]remature close|closed/,
          );
          assert.equal(cleanupCalls, 1);
        } else {
          // An early provider success must never bypass stream backpressure.
          await bounded(
            (async () => {
              while (callbacks.length === 0)
                await new Promise((resolve) => setTimeout(resolve, 1));
            })(),
            "first held write",
          );
          await new Promise((resolve) => setTimeout(resolve, 20));
          assert.equal(settled, false);
          assert.equal(writes, 1);
          for (let page = 0; page < 3; page++) {
            await bounded(
              (async () => {
                while (callbacks.length === 0)
                  await new Promise((resolve) => setTimeout(resolve, 1));
              })(),
              `held page ${page}`,
            );
            await new Promise((resolve) => setTimeout(resolve, 20));
            assert.equal(
              writes,
              page + 1,
              "Do not enqueue another page before drain",
            );
            assert.ok(stream.listenerCount("drain") <= 1);
            assert.ok(stream.listenerCount("error") <= 2);
            callbacks.shift()!();
          }
          await bounded(work, "successful drained export");
          assert.equal(writes, 3);
          assert.equal(cleanupCalls, 0);
        }
        await new Promise(setImmediate);
        for (const event of ["drain", "error", "close", "finish", "end"])
          assert.equal(
            stream.listenerCount(event),
            0,
            `${mode}: stale ${event} listener`,
          );
      } finally {
        stream.destroy();
      }
    }
    await independentUpload("reject");
    await independentUpload("close");
    await independentUpload("early-success");
    report.checks.push(
      "Backpressure: independent provider rejection and premature stream close settle within deadline and clean partial file",
      "Early provider success preserves drain across three pages; temporary listeners removed",
    );

    const baseline = process.env.CORE_PERF_BASELINE_ROOT
      ? loadBaselineModule("lib/order-segmentation.ts")
      : null;
    const baselineCounts = process.env.CORE_PERF_BASELINE_ROOT
      ? loadBaselineModule("lib/company-directory.ts")
      : null;
    if (["true", "candidate"].includes(process.env.CORE_PERF_BENCHMARK || "")) {
      for (const volume of report.protocol.volumes) {
        await fill(volume);
        for (const version of process.env.CORE_PERF_BENCHMARK === "candidate"
          ? ["after"]
          : ["before", "after"]) {
          if (version === "before" && !baseline) continue;
          for (const operation of ["personal-orders", "company-counts"]) {
            const durations: number[] = [],
              queryCounts: number[] = [];
            const run =
              operation === "personal-orders"
                ? () =>
                    nativePersonal(
                      version === "before"
                        ? baseline.restrictNativeOrderList
                        : restrictNativeOrderList,
                    )
                : () =>
                    version === "before"
                      ? baselineCounts.enrichCompanyCounts(query, [
                          { id: "bcomp_perf_a" },
                        ])
                      : enrichCompanyCounts(db, [{ id: "bcomp_perf_a" }]);
            const entry: any = {
              volume,
              version,
              operation,
              status: "running",
            };
            report.benchmarks.push(entry);
            try {
              for (
                let iteration = 0;
                iteration < report.protocol.samples + report.protocol.warmups;
                iteration++
              ) {
                statements = 0;
                const started = performance.now();
                const measured = await run();
                if (operation === "personal-orders")
                  assert.equal(measured.metadata.count, 2);
                else assert.equal(measured[0].order_count, volume);
                const duration = performance.now() - started;
                if (iteration >= report.protocol.warmups) {
                  durations.push(duration);
                  queryCounts.push(statements);
                }
              }
              durations.sort((a, b) => a - b);
              Object.assign(entry, {
                status: "passed",
                samples: durations.length,
                p50_ms: durations[Math.ceil(durations.length * 0.5) - 1],
                p95_ms: durations[Math.ceil(durations.length * 0.95) - 1],
                sql_statements_min: Math.min(...queryCounts),
                sql_statements_max: Math.max(...queryCounts),
              });
              if (version === "after") {
                if (operation === "company-counts")
                  assert.equal(entry.sql_statements_max, 1);
                else
                  assert.ok(
                    entry.sql_statements_max < 30,
                    "Native page must not scan attribution pages",
                  );
              }
            } catch (error) {
              Object.assign(entry, {
                status: "failed",
                error: (error as Error).message.slice(0, 1000),
              });
            }
            console.log(JSON.stringify(entry));
          }
        }
      }
    }
    report.completed_at = new Date().toISOString();
    report.status = report.benchmarks.some(
      (x: any) => x.version === "after" && x.status !== "passed",
    )
      ? "failed"
      : "passed";
  } finally {
    Client.prototype.query = originalQuery;
    if (process.env.CORE_PERF_RECEIPT)
      await writeFile(
        process.env.CORE_PERF_RECEIPT,
        JSON.stringify(report, null, 2) + "\n",
      );
  }
  assert.equal(report.status, "passed");
}
