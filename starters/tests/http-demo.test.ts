import { test } from "node:test";
import assert from "node:assert/strict";
import {
  localHttpDemoCookies,
  type HttpDemoCookieScope,
} from "../shared/backend/src/lib/http-demo";

function scope(
  overrides: Partial<HttpDemoCookieScope> = {},
): HttpDemoCookieScope {
  return {
    enabled: true,
    databaseUrl: new URL(
      "postgres://lab@127.0.0.1:55643/b2b_starter_company_shop",
    ),
    backendUrl: new URL("http://127.0.0.1:9243"),
    databaseName: "b2b_starter_company_shop",
    argv: ["node", "medusa", "start", "--host", "127.0.0.1"],
    ...overrides,
  };
}

test("ordinary applications retain the native session-cookie security defaults", () => {
  assert.equal(localHttpDemoCookies(scope({ enabled: false })), undefined);
});

test("an explicit HTTP loopback demonstration can persist its synthetic Admin session", () => {
  assert.deepEqual(localHttpDemoCookies(scope()), {
    secure: false,
    sameSite: "lax",
    httpOnly: true,
  });
  assert.deepEqual(
    localHttpDemoCookies(
      scope({ argv: ["node", "medusa", "start", "--host=localhost"] }),
    ),
    { secure: false, sameSite: "lax", httpOnly: true },
  );
});

test("the HTTP demo opt-in refuses public endpoints, broad binding and real databases", () => {
  for (const overrides of [
    { backendUrl: new URL("https://shop.example.test") },
    { backendUrl: new URL("http://shop.example.test") },
    { backendUrl: new URL("https://127.0.0.1:9243") },
    { argv: ["node", "medusa", "start", "--host", "0.0.0.0"] },
    { argv: ["node", "medusa", "start"] },
    {
      argv: [
        "node",
        "medusa",
        "start",
        "--host",
        "127.0.0.1",
        "--host",
        "0.0.0.0",
      ],
    },
    {
      databaseUrl: new URL(
        "postgres://lab@db.example.test/b2b_starter_company_shop",
      ),
    },
    { databaseUrl: new URL("postgres://lab@127.0.0.1:55643/merchant_live") },
    { databaseUrl: new URL("http://127.0.0.1/b2b_starter_company_shop") },
    {
      databaseName: "merchant_live",
      databaseUrl: new URL("postgres://lab@127.0.0.1/merchant_live"),
    },
  ])
    assert.throws(
      () => localHttpDemoCookies(scope(overrides)),
      /HTTP loopback.*synthetic/i,
    );
});
