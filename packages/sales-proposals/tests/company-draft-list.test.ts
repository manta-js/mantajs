import "reflect-metadata";
import { negotiationMiddlewares } from "../src/negotiation/middlewares";
import { test } from "node:test";
import assert from "node:assert/strict";
import { RawQueryFragment } from "@medusajs/framework/mikro-orm/core";
import {
  companyDraftListInput,
  companyDraftOrderMiddlewares,
} from "@mantajs/core/lib/drafts";
async function draftListRequest(query: Record<string, unknown>) {
  const req: any = {
    method: "GET",
    path: "/admin/b2b/draft-orders",
    query,
    params: {},
    allowed: [],
  };
  const route = companyDraftOrderMiddlewares.find(
    (route) => route.matcher === "/admin/b2b/draft-orders",
  );
  assert.ok(route, "Draft list middleware is registered");
  for (const middleware of route.middlewares as any[])
    await new Promise<void>((resolve, reject) => {
      Promise.resolve(
        middleware(req, {} as any, (error?: unknown) =>
          error ? reject(error) : resolve(),
        ),
      ).catch(reject);
    });
  return req;
}

test("Draft list middleware keeps Company scope out of native Order filters", async () => {
  const route = negotiationMiddlewares.routes.find(
    (entry) => entry.matcher === "/admin/b2b/draft-orders",
  );
  assert.ok(route, "Negotiation exclusions are registered after native validation");
  for (const companyId of ["bcomp_A", "bcomp_B", undefined]) {
    const req = await draftListRequest({
      ...(companyId ? { company_id: companyId } : {}),
      q: "contact", limit: "5", offset: "10", order: "-created_at",
    });
    for (const middleware of route.middlewares as any[])
      await new Promise<void>((resolve, reject) => {
        Promise.resolve(middleware(req, {}, (error?: unknown) =>
          error ? reject(error) : resolve(),
        )).catch(reject);
      });
    const { filters, skip, take, order } = companyDraftListInput(req).variables as any;
    assert.deepEqual({ skip, take, order, q: filters.q }, {
      skip: 10, take: 5, order: { created_at: "DESC" }, q: "contact",
    });
    const keys = (value: any): string[] => [
      ...Object.keys(value), ...(value.$and ?? []).flatMap(keys),
    ];
    const names = keys(filters);
    assert.ok(!names.includes("company_id"), "company_id is not an Order field");
    assert.equal(names.filter((key) => key === "q").length, 1);
    assert.ok(filters.$and.some((part: any) => part.is_draft_order === true));
    const fragments = names.map((key) => RawQueryFragment.getKnownFragment(key, false));
    const exclusion = fragments.find((part) => part?.sql.includes("b2b_proposition"));
    assert.ok(exclusion);
    assert.match(exclusion.sql, /stage <> 'preparation'/);
    assert.match(exclusion.sql, /b2b_cart_transfer.*hold_committed_at is null/);
    const attribution = fragments.find((part) => part?.sql.includes("b2b_order_context"));
    assert.ok(attribution);
    assert.equal(attribution.sql.includes("ctx.company_id = ?"), !!companyId);
    assert.deepEqual(attribution.params, companyId ? [companyId] : []);
  }
});
