import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import { adminReservationRoutesMiddlewares } from "@medusajs/medusa/api/admin/reservations/middlewares";
import {
  AdminCreateReservation,
  AdminUpdateReservation,
} from "@medusajs/medusa/api/admin/reservations/validators";
import {
  b2bReservationResourceMatcher,
  guardB2BReservationLine,
  guardB2BReservationResource,
  restrictB2BReservationList,
  guardNativeReservationResource,
  guardReservationLine,
  nativeReservationResourceMatcher,
  restrictNativeReservationList,
} from "../src/lib/reservation-segmentation";
import middlewares from "../src/api/middlewares";
import { requireGlobalAdminContext } from "../src/lib/authorize-admin";

const response = { setHeader() {} } as any;
async function run(middleware: any, req: any) {
  let continued = false;
  await middleware(req, response, (error?: unknown) => {
    if (error) throw error;
    continued = true;
  });
  return continued;
}
/** Reservation or line ids listed in `company` belong to a Company order. */
function scope(company: string[] = []) {
  const sql: { query: string; bindings: unknown[] }[] = [];
  return {
    sql,
    scope: {
      resolve: () => ({
        raw: async (query: string, bindings: string[]) => {
          sql.push({ query, bindings });
          return { rows: company.includes(bindings[0]) ? [{ id: bindings[0] }] : [] };
        },
      }),
    },
  };
}
const rejects404 = (promise: Promise<unknown>) =>
  assert.rejects(promise, (error: any) => error.type === "not_found");

test("reservations on Company order lines answer 404 on every method", async () => {
  const s = scope(["resitem_company"]);
  for (const [method, originalUrl] of [
    ["GET", "/admin/reservations/resitem_company"],
    ["POST", "/admin/reservations/resitem_company"],
    ["DELETE", "/admin/reservations/resitem_company/"],
    ["GET", "/ADMIN/RESERVATIONS/resitem%5Fcompany?fields=*"],
  ]) {
    assert.ok(nativeReservationResourceMatcher.test(originalUrl.split("?")[0]));
    await rejects404(
      run(guardNativeReservationResource, { method, originalUrl, scope: s.scope }),
    );
  }
  // The path is case-insensitive; the decoded opaque id keeps its case.
  assert.deepEqual(s.sql[3].bindings, ["resitem_company"]);
  assert.equal(
    await run(guardNativeReservationResource, {
      method: "GET",
      originalUrl: "/admin/reservations/RESITEM%5Fcompany",
      scope: s.scope,
    }),
    true,
  );
  assert.deepEqual(s.sql[4].bindings, ["RESITEM_company"]);
  // Company origin via the order line, attribution or pending placement.
  const query = s.sql[0].query;
  assert.match(query, /from reservation_item r/);
  assert.match(query, /line_detail\.item_id = r\.line_item_id/);
  assert.match(query, /b2b_order_context/);
  assert.match(query, /b2b_order_placement/);
});

test("personal and unlinked reservations keep the native routes", async () => {
  const s = scope(["resitem_company"]);
  for (const originalUrl of [
    "/admin/reservations/resitem_personal",
    "/admin/reservations/resitem_no_line",
  ])
    assert.equal(
      await run(guardNativeReservationResource, { originalUrl, scope: s.scope }),
      true,
    );
});

test("reservation creation refuses a Company order line", async () => {
  const s = scope(["ordli_company"]);
  for (const req of [
    { validatedBody: { line_item_id: "ordli_company" }, body: {} },
    { body: { line_item_id: "ordli_company" } },
  ])
    await rejects404(run(guardReservationLine, { ...req, scope: s.scope }));
  assert.match(s.sql[0].query, /line_detail\.item_id = \?/);
  assert.match(s.sql[0].query, /b2b_order_placement/);
  for (const body of [
    { line_item_id: "ordli_personal", location_id: "sloc", inventory_item_id: "iitem", quantity: 1 },
    { location_id: "sloc", inventory_item_id: "iitem", quantity: 1 },
  ])
    assert.equal(
      await run(guardReservationLine, { body, validatedBody: body, scope: s.scope }),
      true,
    );
});

test("reservation lists keep the native filters and exclude Company lines", async () => {
  const headers: Record<string, string> = {};
  const req: any = { filterableFields: { line_item_id: ["ordli_1"], location_id: "sloc" } };
  let continued = false;
  await restrictNativeReservationList(
    req,
    { setHeader: (k: string, v: string) => (headers[k] = v) } as any,
    () => {
      continued = true;
    },
  );
  assert.equal(continued, true);
  assert.equal(headers["Cache-Control"], "private, no-store");
  const keys = Object.keys(req.filterableFields);
  assert.deepEqual(keys.slice(0, 2), ["line_item_id", "location_id"]);
  const sql = String(RawQueryFragment.getKnownFragment(keys[2], false)!.sql);
  assert.match(sql, /line_item_id is null or not exists/);
  assert.match(sql, /b2b_order_placement/);
});

test("the reservation boundary is wired beside the native validators", () => {
  const routes = middlewares.routes ?? [];
  const at = (matcher: string, method: "GET" | "POST") =>
    routes.filter(
      (route) =>
        route.matcher === matcher &&
        (route.methods ?? []).includes(method),
    );
  assert.ok(
    at("/admin/reservations", "GET").some((r) =>
      r.middlewares?.includes(restrictNativeReservationList),
    ),
  );
  assert.ok(
    at("/admin/reservations", "POST").some((r) =>
      r.middlewares?.includes(guardReservationLine),
    ),
  );
  assert.ok(
    routes.some(
      (r) =>
        r.matcher === nativeReservationResourceMatcher &&
        r.middlewares?.includes(guardNativeReservationResource),
    ),
  );
  // The native contract stays: native routes never re-register its validators;
  // only the B2B mirror reuses them, under /admin/b2b/reservations.
  const native = adminReservationRoutesMiddlewares.flatMap((r) => r.middlewares ?? []);
  assert.ok(native.length > 0);
  for (const route of routes)
    if (!String(route.matcher).startsWith("/admin/b2b/reservations"))
      for (const middleware of route.middlewares ?? [])
        assert.ok(!native.includes(middleware), String(route.matcher));
});


// B2B prefix: reservations on lines of attributed Company orders.

/**
 * Ids in `company` are attributed Company records; `drafts` are attributed
 * Company Drafts, found only when the query does not require a confirmed order.
 */
function b2bScope(company: string[] = [], drafts: string[] = []) {
  const sql: { query: string; bindings: unknown[] }[] = [];
  return {
    sql,
    scope: {
      resolve: () => ({
        raw: async (query: string, bindings: string[]) => {
          sql.push({ query, bindings });
          const confirmedOnly = /is_draft_order = false/.test(query);
          const hit =
            company.includes(bindings[0]) ||
            (!confirmedOnly && drafts.includes(bindings[0]));
          return { rows: hit ? [{ id: bindings[0] }] : [] };
        },
      }),
    },
  };
}

test("B2B reservations expose only attributed Company lines", async () => {
  const s = b2bScope(["resitem_company"], ["resitem_draft"]);
  for (const [method, originalUrl] of [
    ["GET", "/admin/b2b/reservations/resitem_company"],
    ["POST", "/admin/b2b/reservations/resitem_company"],
    ["DELETE", "/admin/b2b/reservations/resitem_company/"],
    ["GET", "/ADMIN/B2B/RESERVATIONS/resitem%5Fcompany?fields=*"],
  ]) {
    assert.ok(b2bReservationResourceMatcher.test(originalUrl.split("?")[0]));
    assert.equal(
      await run(guardB2BReservationResource, { method, originalUrl, scope: s.scope }),
      true,
      `${method} ${originalUrl}`,
    );
  }
  for (const id of ["resitem_personal", "resitem_no_line", "resitem_pending"])
    for (const method of ["GET", "POST", "DELETE"])
      await rejects404(
        run(guardB2BReservationResource, {
          method,
          originalUrl: `/admin/b2b/reservations/${id}`,
          scope: s.scope,
        }),
      );
  const { query, bindings } = s.sql[0];
  assert.deepEqual(bindings, ["resitem_company"]);
  assert.match(query, /from reservation_item r/);
  assert.match(query, /r\.line_item_id is not null/);
  assert.match(query, /b2b_order_context line_ctx/);
  assert.match(query, /line_ctx\.deleted_at is null/);
  // A pending placement alone never reaches the B2B prefix.
  assert.doesNotMatch(query, /b2b_order_placement/);
  // The native and B2B resource guards never cover each other's prefix.
  assert.ok(!nativeReservationResourceMatcher.test("/admin/b2b/reservations/r1"));
  assert.ok(!b2bReservationResourceMatcher.test("/admin/reservations/r1"));
});

test("B2B reservation writes require a confirmed Company order", async () => {
  const s = b2bScope([], ["resitem_draft"]);
  for (const method of ["GET", "HEAD", "get"])
    assert.equal(
      await run(guardB2BReservationResource, {
        method,
        originalUrl: "/admin/b2b/reservations/resitem_draft",
        scope: s.scope,
      }),
      true,
    );
  for (const method of ["POST", "DELETE"])
    await rejects404(
      run(guardB2BReservationResource, {
        method,
        originalUrl: "/admin/b2b/reservations/resitem_draft",
        scope: s.scope,
      }),
    );
  assert.match(s.sql.at(-1)!.query, /line_order\.is_draft_order = false/);
});

test("B2B reservation creation requires a confirmed Company line", async () => {
  const s = b2bScope(["ordli_company"], ["ordli_draft"]);
  const body = {
    line_item_id: "ordli_company",
    inventory_item_id: "iitem",
    location_id: "sloc",
    quantity: 1,
  };
  assert.equal(
    await run(guardB2BReservationLine, { body, validatedBody: body, scope: s.scope }),
    true,
  );
  assert.match(s.sql[0].query, /is_draft_order = false/);
  assert.deepEqual(s.sql[0].bindings, ["ordli_company"]);
  for (const line_item_id of ["ordli_personal", "ordli_draft", "ordli_pending", "", null])
    await rejects404(
      run(guardB2BReservationLine, {
        body: { ...body, line_item_id },
        validatedBody: { ...body, line_item_id },
        scope: s.scope,
      }),
    );
  // A reservation without a line stays native.
  const { line_item_id: _, ...unlinked } = body;
  await rejects404(
    run(guardB2BReservationLine, { body: unlinked, validatedBody: unlinked, scope: s.scope }),
  );
  // Both readings of the body must name the Company line.
  for (const req of [
    { body: { ...body, line_item_id: "ordli_personal" }, validatedBody: body },
    { body, validatedBody: { ...body, line_item_id: "ordli_personal" } },
  ])
    await rejects404(run(guardB2BReservationLine, { ...req, scope: s.scope }));
});

test("the native update contract cannot move a reservation to another line", () => {
  assert.equal(
    AdminUpdateReservation.safeParse({ quantity: 2, line_item_id: "ordli_personal" })
      .success,
    false,
  );
  assert.equal(AdminUpdateReservation.safeParse({ quantity: 2 }).success, true);
  assert.equal(
    AdminCreateReservation.safeParse({
      line_item_id: "ordli_company",
      inventory_item_id: "iitem",
      location_id: "sloc",
      quantity: 1,
      company_id: "comp_forged",
    }).success,
    false,
  );
});

test("B2B reservation lists filter in SQL before count and paging", async () => {
  const headers: Record<string, string> = {};
  const req: any = { filterableFields: { line_item_id: ["ordli_1"], location_id: "sloc" } };
  let continued = false;
  await restrictB2BReservationList(
    req,
    { setHeader: (k: string, v: string) => (headers[k] = v) } as any,
    () => {
      continued = true;
    },
  );
  assert.equal(continued, true);
  assert.equal(headers["Cache-Control"], "private, no-store");
  const keys = Object.keys(req.filterableFields);
  assert.deepEqual(keys.slice(0, 2), ["line_item_id", "location_id"]);
  assert.equal(keys.length, 3);
  const sql = String(RawQueryFragment.getKnownFragment(keys[2], false)!.sql);
  assert.match(sql, /line_item_id is not null and exists/);
  assert.match(sql, /b2b_order_context line_ctx/);
  assert.doesNotMatch(sql, /b2b_order_placement/);
});

test("B2B reservations mirror the native chain and add their boundary", () => {
  const routes = middlewares.routes ?? [];
  const chain = (matcher: string, method: "GET" | "POST" | "DELETE") =>
    routes
      .filter((r) => r.matcher === matcher && (r.methods ?? []).includes(method))
      .flatMap((r) => r.middlewares ?? []);
  for (const route of adminReservationRoutesMiddlewares) {
    const matcher = String(route.matcher).replace("/admin", "/admin/b2b");
    const mirrored = routes.find(
      (r) =>
        r.matcher === matcher &&
        String(r.methods ?? []) === String(route.method ?? []),
    );
    assert.ok(mirrored, matcher);
    // The global-context check precedes native authorization and validators.
    assert.equal(mirrored.middlewares![0], requireGlobalAdminContext, matcher);
    assert.deepEqual(
      mirrored!.middlewares!.slice(1, 1 + route.middlewares!.length),
      route.middlewares,
      matcher,
    );
  }
  const list = chain("/admin/b2b/reservations", "GET");
  assert.equal(list.at(-1), restrictB2BReservationList);
  const create = chain("/admin/b2b/reservations", "POST");
  assert.equal(create.at(-1), guardB2BReservationLine);
  for (const method of ["GET", "POST", "DELETE"] as const)
    assert.ok(!chain("/admin/b2b/reservations/:id", method).includes(guardB2BReservationLine));
  assert.ok(
    routes.some(
      (r) =>
        r.matcher === b2bReservationResourceMatcher &&
        r.middlewares?.includes(guardB2BReservationResource),
    ),
  );
  // The B2B boundary never reaches the native routes, and vice versa.
  for (const method of ["GET", "POST"] as const) {
    const native = chain("/admin/reservations", method);
    assert.ok(!native.includes(restrictB2BReservationList));
    assert.ok(!native.includes(guardB2BReservationLine));
  }
  assert.ok(!create.includes(guardReservationLine));
  assert.ok(!list.includes(restrictNativeReservationList));
});

test("B2B reservation routes reuse the native handlers", async () => {
  const list = await import("../src/api/admin/b2b/reservations/route.ts");
  const item = await import("../src/api/admin/b2b/reservations/[id]/route.ts");
  const nativeList = await import("@medusajs/medusa/api/admin/reservations/route");
  const nativeItem = await import("@medusajs/medusa/api/admin/reservations/[id]/route");
  assert.equal(list.GET, nativeList.GET);
  assert.equal(list.POST, nativeList.POST);
  assert.equal(item.GET, nativeItem.GET);
  assert.equal(item.POST, nativeItem.POST);
  assert.equal(item.DELETE, nativeItem.DELETE);
});
