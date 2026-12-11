import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import { readCommercePermissions } from "../build/generation/core-commerce-permissions.mts";

const core = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dashboard = path.resolve(core, "../dashboard");
test("Core retains native offer route permissions declared in the native router", () => {
  const permissions = readCommercePermissions({
    dashboardRoot: dashboard, draftSource: fileURLToPath(import.meta.url), draftScreens: {},
    entries: {
      priceListList: "price-lists/price-list-list", priceListCreate: "price-lists/price-list-create",
      priceListConfiguration: "price-lists/price-list-configuration", promotionList: "promotions/promotion-list",
      promotionCreate: "promotions/promotion-create", editRules: "promotions/common/edit-rules",
      campaignList: "campaigns/campaign-list", campaignAddPromotions: "campaigns/add-campaign-promotions",
    },
  });
  assert.deepEqual(permissions.priceListList.permissions, ["price_list:read"]);
  assert.ok(permissions.priceListCreate.permissions?.includes("price_list:create"));
  assert.ok(permissions.priceListCreate.permissions?.includes("product:read"));
  assert.ok(permissions.priceListConfiguration.permissions?.includes("price_list:update"));
  assert.deepEqual(permissions.promotionList.permissions, ["promotion:read"]);
  assert.ok(permissions.promotionCreate.permissions?.includes("promotion:create"));
  assert.ok(permissions.editRules.permissions?.includes("promotion:update"));
  assert.deepEqual(permissions.campaignList.permissions, ["campaign:read"]);
  assert.ok(permissions.campaignAddPromotions.permissions?.includes("campaign:update"));
  assert.ok(permissions.campaignAddPromotions.permissions?.includes("promotion:update"));
});

for (const family of ["price-lists", "promotions", "campaigns"]) {
  const files = await readdir(path.join(core, "src/admin/routes/b2b", family), { recursive: true });
  for (const relative of files.filter(file => file.endsWith("page.tsx"))) {
    const file = path.join(core, "src/admin/routes/b2b", family, relative);
    const source = await readFile(file, "utf8");
    if (!source.includes("commerceScreen(") && !source.includes("commerceDetail(")) continue;
    test(`${family}/${relative} exposes its native permission metadata to the host router`, async () => {
      const result = await build({ entryPoints: [file], bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", external: ["react/jsx-runtime"],
        plugins: [{ name: "screen-boundary", setup(builder) {
          builder.onResolve({ filter: /commerce\/screen$/ }, () => ({ path: "screen", namespace: "boundary" }));
          builder.onResolve({ filter: /^@medusajs\/admin-sdk$/ }, () => ({ path: "sdk", namespace: "boundary" }));
          builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ contents: args.path === "sdk" ? "export const defineRouteConfig = value => value;" : "export const commerceScreen = name => ({Page:()=>null,handle:{permissions:['native:required'],requireAll:true}}); export const commerceDetail = commerceScreen;", loader: "js" }));
        } }],
      });
      // The boundary replaces only the lazy native bundle, not the production route adapter.
      const mod = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text.replaceAll('"react/jsx-runtime"', JSON.stringify(new URL("../../../node_modules/react/jsx-runtime.js", import.meta.url).href))).toString("base64")}`);
      assert.deepEqual(mod.handle?.permissions, ["native:required"]);
      if (relative === "page.tsx") assert.deepEqual(mod.config.permissions, [{ "price-lists": "price_list:read", promotions: "promotion:read", campaigns: "campaign:read" }[family]]);
    });
  }
}
test("Campaign create uses the native sibling route topology", async () => {
  const source = await readFile(path.join(core, "src/admin/routes/b2b/campaigns/create/page.tsx"), "utf8");
  assert.ok(source.includes('commerceScreen("campaignCreate")'));
});
test.after(() => stop());
