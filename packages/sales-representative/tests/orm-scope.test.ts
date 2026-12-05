import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { asValue, createContainer } from "@medusajs/framework/awilix";
import {
  salesResourceFilter,
  SALES_SCOPE_KEY,
} from "@mantajs/core/sales-scope";
import {
  portfolioPredicate,
  anyRepresentativePredicate,
  groupPredicate,
} from "../src/portfolio";

test("the public Core scope bridge composes real portfolio SQL with MikroORM alias fragments", () => {
  const scope = createContainer().register({
    [SALES_SCOPE_KEY]: asValue({
      actor_id: "alice",
      restricted: true,
      user_ids: ["alice"],
    }),
    sales_representative: asValue({
      portfolioQuery: {
        portfolioPredicate,
        anyRepresentativePredicate,
        groupPredicate,
      },
    }),
  });
  for (const resource of [
    "company",
    "owned",
    "order",
    "customer",
    "group",
  ] as const)
    assert.doesNotThrow(
      () => salesResourceFilter(scope as any, resource),
      resource,
    );
});
