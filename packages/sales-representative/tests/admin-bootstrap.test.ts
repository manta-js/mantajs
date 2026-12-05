import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { HttpTypes } from "@medusajs/framework/types";
import { asValue, createContainer } from "@medusajs/framework/awilix";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { MedusaError } from "@medusajs/framework/utils";
import { GET as nativeModules } from "@medusajs/medusa/api/admin/modules/route";
import { salesPortfolioGuard } from "../src/api/middlewares";

function fixture(
  path: string,
  method = "GET",
  query: Record<string, unknown> = {},
  mode = "restricted",
  active = true,
) {
  const scope = createContainer().register({
    sales_representative: asValue({
      getProfile: async () => ({ user_id: "bob", mode, active }),
    }),
  });
  let body: unknown;
  let next = 0;
  const headers: Record<string, string> = {};
  const req: any = {
    originalUrl: path,
    method,
    query,
    body: {},
    auth_context: { actor_type: "user", actor_id: "bob" },
    scope,
  };
  const res: any = {
    json: (value: unknown) => {
      body = value;
      return res;
    },
    setHeader: (name: string, value: string) => {
      headers[name] = value;
    },
  };
  return {
    req,
    res,
    scope,
    headers,
    body: () => body,
    next: () => next,
    run: () =>
      salesPortfolioGuard(req, res, () => {
        next++;
      }),
  };
}
const forbidden = (error: any) => error.type === MedusaError.Types.FORBIDDEN;

test("native module discovery reaches the actual handler and preserves installed RBAC rather than inventing permissions", async () => {
  const f = fixture("/admin/modules", "GET", {
    fields: "*,configuration,secrets",
  });
  await f.run();
  assert.equal(f.next(), 1);
  assert.equal(f.body(), undefined);
  const previous = MedusaModule.getModuleKeys;
  try {
    MedusaModule.getModuleKeys = () => ["rbac", "settings", "b2b_core"];
    await nativeModules(f.req, f.res);
    const expected: HttpTypes.AdminModulesListResponse = {
      modules: [{ key: "rbac" }, { key: "settings" }, { key: "b2b_core" }],
    };
    assert.deepEqual(f.body(), expected);
  } finally {
    MedusaModule.getModuleKeys = previous;
  }
  assert.equal(f.headers["Cache-Control"], "private, no-store");
});
for (const zone of ["sidebar", "settings.sidebar", "topbar"]) {
  for (const method of ["GET", "HEAD"]) {
    test(`restricted ${method} ${zone} uses built-in layouts without querying private custom configuration`, async () => {
      const f = fixture(`/admin/layouts/${zone}/configuration`, method);
      // Any attempted settings/query resolution would fail: the fixture has neither.
      await f.run();
      const expected: HttpTypes.AdminLayoutConfigurationResponse = {
        personal_configuration: null,
        default_configuration: null,
        active_scope: "default",
      };
      assert.deepEqual(f.body(), expected);
      assert.equal(f.next(), 0);
    });
  }
}
test("the shell's customization existence check returns a typed empty per-profile projection", async () => {
  const f = fixture("/admin/layouts/configurations?limit=1&fields=id", "GET", {
    limit: "1",
    fields: "id",
  });
  await f.run();
  const expected: HttpTypes.AdminLayoutConfigurationListResponse = {
    layout_configurations: [],
    count: 0,
    offset: 0,
    limit: 1,
  };
  assert.deepEqual(f.body(), expected);
  assert.equal(f.next(), 0);
});
test("restricted global search-index configuration is disabled without querying schemas, status, counts or Companies", async () => {
  const f = fixture("/admin/search-indexes");
  await f.run();
  const expected: HttpTypes.AdminSearchIndexListResponse = {
    search_indexes: [],
    enabled: false,
  };
  assert.deepEqual(f.body(), expected);
  assert.equal(f.next(), 0);
});
test("only the exact native read-only Cloud announcement feed is delegated, keeping its native policy", async () => {
  const f = fixture("/admin/cloud/announcements");
  await f.run();
  assert.equal(f.next(), 1);
  assert.equal(f.body(), undefined);
});
test("static route casing preserves narrow bootstrap reads", async () => {
  const f = fixture("/ADMIN/MODULES", "HEAD");
  await f.run();
  assert.equal(f.next(), 1);
  const layout = fixture("/admin/LAYOUTS/SETTINGS.SIDEBAR/CONFIGURATION");
  await layout.run();
  assert.equal(layout.next(), 0);
  assert.ok(layout.body());
});
for (const [path, method, query] of [
  ["/admin/modules", "POST", {}],
  ["/admin/modules/module", "GET", {}],
  ["/admin/layouts/settings.sidebar/configuration", "POST", {}],
  ["/admin/layouts/topbar/configuration", "DELETE", {}],
  ["/admin/layouts/private-business.configuration/configuration", "GET", {}],
  ["/admin/layouts/configurations", "GET", { fields: "*", limit: "1" }],
  [
    "/admin/layouts/configurations",
    "GET",
    { fields: "id", limit: "1", user_id: "another-admin" },
  ],
  ["/admin/layouts/settings.sidebar/configuration/private", "GET", {}],
  ["/admin/search-indexes/companies", "GET", {}],
  ["/admin/search-indexes/companies/reindex", "POST", {}],
  ["/admin/search-indexes", "GET", { fields: "*" }],
  ["/admin/search", "GET", { q: "Company C" }],
  ["/admin/cloud/announcements", "POST", {}],
  ["/admin/cloud/announcement-preferences", "GET", {}],
  ["/admin/cloud/announcements/private", "GET", {}],
  ["/admin/cloud/credentials", "GET", {}],
  ["/admin/orders", "GET", {}],
  ["/admin/customers", "GET", {}],
  ["/admin/users", "GET", {}],
  ["/admin/stores", "POST", {}],
] as const) {
  test(`${method} ${path} remains refused outside the narrow bootstrap contract ${JSON.stringify(query)}`, async () => {
    const f = fixture(path, method, query);
    await assert.rejects(f.run, forbidden);
    assert.equal(f.next(), 0);
    assert.equal(f.body(), undefined);
  });
}
test("open profiles keep native layout behavior", async () => {
  const open = fixture(
    "/admin/layouts/private-business.configuration/configuration",
    "GET",
    {},
    "open",
  );
  await open.run();
  assert.equal(open.next(), 1);
  assert.equal(open.body(), undefined);
});

for (const mode of ["restricted", "open"]) {
  for (const method of ["GET", "HEAD"]) {
    test(`inactive ${mode} ${method} can finish native bootstrap and read its own scalar identity/context`, async () => {
      for (const path of [
        "/admin/modules",
        "/admin/cloud/announcements",
        "/admin/b2b/sales-representative-context",
      ]) {
        const f = fixture(path, method, {}, mode, false);
        await f.run();
        assert.equal(f.next(), 1);
        assert.equal(f.body(), undefined);
      }
      const self = fixture(
        "/admin/users/me",
        method,
        { fields: "*,metadata,*roles.users" },
        mode,
        false,
      );
      await self.run();
      assert.equal(self.next(), 1);
      assert.equal(
        self.req.query.fields,
        "id,first_name,last_name,email,avatar_url,created_at,updated_at",
      );
      const layout = fixture(
        "/admin/layouts/sidebar/configuration",
        method,
        {},
        mode,
        false,
      );
      await layout.run();
      assert.deepEqual(layout.body(), {
        personal_configuration: null,
        default_configuration: null,
        active_scope: "default",
      });
      const exists = fixture(
        "/admin/layouts/configurations",
        method,
        { fields: "id", limit: "1" },
        mode,
        false,
      );
      await exists.run();
      assert.deepEqual(exists.body(), {
        layout_configurations: [],
        count: 0,
        offset: 0,
        limit: 1,
      });
      const indexes = fixture("/admin/search-indexes", method, {}, mode, false);
      await indexes.run();
      assert.deepEqual(indexes.body(), { search_indexes: [], enabled: false });
    });
  }
  test(`inactive ${mode} never becomes an unprofiled Admin or gains business/catalogue/write access`, async () => {
    for (const [path, method] of [
      ["/admin/users/me", "POST"],
      ["/admin/users/another-admin", "GET"],
      ["/admin/users/me/roles", "GET"],
      ["/admin/modules", "POST"],
      ["/admin/products", "GET"],
      ["/admin/b2b/companies", "GET"],
      ["/admin/b2b/orders", "GET"],
      ["/admin/customers", "GET"],
      ["/admin/b2b/sales-representative-reports", "GET"],
      ["/admin/manta/documents/private-document", "GET"],
      ["/admin/cloud/credentials", "GET"],
      ["/admin/b2b/sales-representative-context", "POST"],
      ["/admin/layouts/sidebar/configuration", "POST"],
    ]) {
      const f = fixture(path, method, {}, mode, false);
      await assert.rejects(f.run, forbidden);
      assert.equal(f.next(), 0);
      assert.equal(f.body(), undefined);
    }
  });
}
