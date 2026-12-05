import { adaptNativeDraftItemsSave } from "./native-draft-items-save.mjs"
import { readCommercePermissions } from "./core-commerce-permissions.mjs"
import { adaptNativeDraftPromotions } from "./native-draft-promotions.mjs"
import { adaptNativeActivityActorDisclosure } from "./native-activity-actor-disclosure.mjs"
import { rewriteCoreDraftHooks, assertCoreDashboardHooks } from "./adapt-core-draft-order.mjs"
import { adaptReportedDraftMutationErrors } from "./adapt-reported-mutation-errors.mjs"
import { adaptCoreDraftPromotionRequest } from "./adapt-core-draft-promotion-request.mjs"
import { adaptCoreDraftCustomerActions } from "./adapt-core-draft-customer-actions.mjs"
import { adaptNativeDraftEditInitiation } from "./native-draft-edit-initiation.mjs"
import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { createHash } from "node:crypto"
import { fileURLToPath } from "node:url"
import { createRequire } from "node:module"

const root = fileURLToPath(new URL("..", import.meta.url))
const dashboardArg = process.argv.indexOf("--dashboard-root")
const dashboard = dashboardArg < 0 ? path.join(root, "packages/dashboard") : path.resolve(process.argv[dashboardArg + 1])
const native = path.join(dashboard, "src")
const { build } = createRequire(path.join(native, "../package.json"))("esbuild")
const core = path.join(root, "packages/core/src/admin/commerce")
// The standalone Core uses the same native combobox as the optional Dashboard.
// Keep the small local import adapter generated rather than maintaining two UIs.
const nativeComboboxPath = path.join(core, "../components/native-combobox.tsx")
const nativeCombobox = "// Adapted from the MIT Medusa 2.23.1 Dashboard combobox. Copyright (c) Medusa.\n" +
  (await readFile(path.join(native, "components/inputs/combobox/combobox.tsx"), "utf8"))
    .replace('import { genericForwardRef } from "../../utilities/generic-forward-ref"', 'import { genericForwardRef } from "./native-forward-ref"')
if (process.argv.includes("--write")) await writeFile(nativeComboboxPath, nativeCombobox)
if (process.argv.includes("--check") && await readFile(nativeComboboxPath, "utf8") !== nativeCombobox)
  throw Error("Core native combobox is stale. Regenerate it with --write.")
const entries = {
  orderExport: "orders/order-export",
  orderDetail: "orders/order-detail",
  orderCreateFulfillment: "orders/order-create-fulfillment",
  orderReceiveReturn: "orders/order-receive-return",
  orderAllocateItems: "orders/order-allocate-items",
  orderCreateShipment: "orders/order-create-shipment",
  orderCreateReturn: "orders/order-create-return",
  orderCreateClaim: "orders/order-create-claim",
  orderCreateExchange: "orders/order-create-exchange",
  orderCreateEdit: "orders/order-create-edit",
  orderCreateRefund: "orders/order-create-refund",
  orderEditEmail: "orders/order-edit-email",
  orderEditShippingAddress: "orders/order-edit-shipping-address",
  orderEditBillingAddress: "orders/order-edit-billing-address",
  orderMetadata: "orders/order-metadata",
  priceListList: "price-lists/price-list-list",
  priceListCreate: "price-lists/price-list-create",
  priceListDetail: "price-lists/price-list-detail",
  priceListEdit: "price-lists/price-list-edit",
  priceListConfiguration: "price-lists/price-list-configuration",
  priceListPricesAdd: "price-lists/price-list-prices-add",
  priceListPricesEdit: "price-lists/price-list-prices-edit",
  priceListMetadata: "price-lists/price-list-metadata",
  promotionList: "promotions/promotion-list",
  promotionCreate: "promotions/promotion-create",
  promotionDetail: "promotions/promotion-detail",
  promotionEditDetails: "promotions/promotion-edit-details",
  promotionAddCampaign: "promotions/promotion-add-campaign",
  editRules: "promotions/common/edit-rules",
  promotionMetadata: "promotions/promotion-metadata",
  campaignList: "campaigns/campaign-list",
  campaignCreate: "campaigns/campaign-create",
  campaignDetail: "campaigns/campaign-detail",
  campaignEdit: "campaigns/campaign-edit",
  campaignConfiguration: "campaigns/campaign-configuration",
  campaignBudgetEdit: "campaigns/campaign-budget-edit",
  campaignAddPromotions: "campaigns/add-campaign-promotions",
}
const draftScreens = {
  draftList: "/draft-orders",
  draftCreate: "/draft-orders/create",
  draftDetail: "/draft-orders/:id",
  draftEmail: "/draft-orders/:id/email",
  draftItems: "/draft-orders/:id/items",
  draftMetadata: "/draft-orders/:id/metadata",
  draftPromotions: "/draft-orders/:id/promotions",
  draftShipping: "/draft-orders/:id/shipping",
}
const permissionMetadata = readCommercePermissions({ dashboardRoot: dashboard, draftSource: path.join(core, "draft-source.mjs"), entries, draftScreens })
const permissionSource = [
  "// Generated native2.23.1 route metadata; no UI runtime imports.",
  'import type { ComponentProps } from "react";',
  'import type { PermissionGuard } from "@medusajs/dashboard/hooks";',
  'type NativeHandle = Partial<Pick<ComponentProps<typeof PermissionGuard>, "permissions" | "requireAll">>;',
  `export const commercePermissions: Record<string, NativeHandle> = ${JSON.stringify(permissionMetadata, null, 2)};`,
  "",
].join("\n")
const content = [
  ...Object.entries(entries).map(([key, source]) => `import * as ${key} from ${JSON.stringify(path.join(native,"routes",source))};`),
  `import draftExtension from ${JSON.stringify(path.join(core,"draft-source.mjs"))};`,
  `const draftRoutes = draftExtension.routeModule.routes.flatMap(route => [route, ...route.children ?? []]);`,
  `const draftScreens = Object.fromEntries(Object.entries(${JSON.stringify(draftScreens)}).map(([name, path]) => [name, draftRoutes.find(route => route.path === path)]));`,
  `export const screens = { ${Object.keys(entries).join(", ")}, ...draftScreens };`,
  `export { queryClient } from ${JSON.stringify(path.join(native,"lib/query-client"))};`,
].join("\n")

const result = await build({
  absWorkingDir: root,
  stdin: { contents: content, sourcefile: "core-commerce.ts", resolveDir: root },
  bundle: true,
  packages: "external",
  format: "esm",
  jsx: "automatic",
  target: "es2022",
  legalComments: "inline",
  metafile: true,
  write: false,
  define: {
    __BASE__: '"/"',
    // Keep __STOREFRONT_URL__ for the native consumer build, like __BACKEND_URL__.
    __STORE_URL__: '""',
  },
  plugins: [{
    name: "standalone-core-host",
    setup(builder) {
      builder.onResolve({ filter: /\/hooks\/use-offer-targeting$/ }, () => ({
        path: path.join(core, "use-offer-targeting.tsx"),
      }))
      builder.onLoad({ filter: /\/lib\/client\/client\.ts$/ }, () => ({
        contents: `
          import Medusa from "@medusajs/js-sdk";
          export const backendUrl = typeof __BACKEND_URL__ === "string" ? __BACKEND_URL__ : "/";
          const authType = typeof __AUTH_TYPE__ === "string" ? __AUTH_TYPE__ : "session";
          const jwtTokenStorageKey = typeof __JWT_TOKEN_STORAGE_KEY__ === "string" ? __JWT_TOKEN_STORAGE_KEY__ : undefined;
          export const sdk = new Medusa({ baseUrl: backendUrl, auth: { type: authType, jwtTokenStorageKey } });
        `,
        loader: "ts",
        resolveDir: path.join(native, "lib/client"),
      }))
      builder.onLoad({ filter: /\/lib\/storefront\.ts$/ }, async ({path: source}) => {
        const contents = await readFile(source, "utf8")
        const token = "__STOREFRONT_URL__"
        if (contents.split(token).length !== 2) throw new Error("Native storefront global changed; review the Core adapter")
        return {
          contents: contents.replace(token, '(typeof __STOREFRONT_URL__ === "undefined" ? undefined : __STOREFRONT_URL__)'),
          loader: "ts",
          resolveDir: path.dirname(source),
        }
      })
      builder.onLoad({ filter: /\/lib\/query-client\.ts$/ }, async ({path: source}) => ({
        contents: (await readFile(source, "utf8"))
          .replace('__BACKEND_URL__ ?? "/"', 'typeof __BACKEND_URL__ === "string" ? __BACKEND_URL__ : "/"')
          // The host owns sign-in. Drop inactive caches when the Core pages unmount.
          .replace('staleTime: 90000,', 'staleTime: 0, gcTime: 0,'),
        loader: "ts",
        resolveDir: path.dirname(source),
      }))
      builder.onLoad({ filter: /\/commerce-space-provider\/index\.tsx$/ }, () => ({
        contents: `
          import { b2bSdk } from "../../lib/client";
          import { scopeQueryKey, toSpacePath } from "../../lib/commerce-space/space";
          const value = { space: "b2b", sdk: b2bSdk, scope: (key) => scopeQueryKey("b2b", key) };
          export const useCommerceSpace = () => value;
          export const commerceSpaceOfRequest = () => value;
          export const commerceSpace = () => value;
          const spacePath = (to) => toSpacePath("b2b", to);
          export const useSpacePath = () => spacePath;
        `,
        loader: "tsx",
        resolveDir: path.join(native, "providers/commerce-space-provider"),
      }))
      builder.onLoad({ filter: /\/draft-source\.mjs$/ }, async ({path: source}) => ({
        contents: adaptNativeDraftItemsSave(adaptNativeDraftPromotions(rewriteCoreDraftHooks(adaptNativeDraftEditInitiation(adaptReportedDraftMutationErrors(adaptCoreDraftPromotionRequest(adaptCoreDraftCustomerActions(adaptNativeActivityActorDisclosure(await readFile(source, "utf8")))))), native, core)), path.join(core, "draft-item-editor-context.tsx")),
        loader: "js",
        resolveDir: path.dirname(source),
      }))
      builder.onLoad({ filter: /\.tsx\.source$/ }, async ({path: source}) => ({
        contents: (await readFile(source, "utf8")).replace(
          /"\.\.\/\.\.\/\.\.\/lib\/commerce-space\/company-draft"/g,
          JSON.stringify(path.join(core,"company-draft.ts")),
        ).replace(/from\s+["'](\.{1,2}\/[^"']+)["']/g, (_match, specifier) =>
          "from " + JSON.stringify(path.resolve(native, "routes/b2b/draft-orders", specifier)),
        ),
        loader: "tsx",
        // These sources retain the old virtual route placement, whose directory
        // no longer exists after Core took ownership. Resolve imports explicitly.
        resolveDir: native,
      }))
      // Share the host's actual permission contexts; retain native checks.
      builder.onLoad({ filter: /\/providers\/permissions-provider\/index\.ts$/ }, () => ({
        contents: 'export { usePermissions, useRegisterPermissions, useRequiredPermissions, PermissionsProvider, PermissionsRequirement } from "@medusajs/dashboard/hooks";',
        loader: "ts", resolveDir: native,
      }))
      builder.onLoad({ filter: /\/providers\/permissions-provider\/use-permissions\.tsx$/ }, () => ({
        contents: 'export { usePermissions } from "@medusajs/dashboard/hooks";',
        loader: "tsx", resolveDir: native,
      }))
      builder.onLoad({ filter: /\/components\/common\/permission-guard\/permission-guard\.tsx$/ }, () => ({
        contents: 'export { PermissionGuard } from "@medusajs/dashboard/hooks";',
        loader: "tsx", resolveDir: native,
      }))
      builder.onLoad({ filter: /\/layout-composer\/layout-composer\.tsx$/ }, () => ({
        contents: 'export { LayoutComposer } from "@medusajs/dashboard/components";',
        loader: "tsx",
        resolveDir: path.join(native, "components/layout-composer"),
      }))
    },
  }],
})
const dependencies = [...new Set(Object.values(result.metafile.outputs).flatMap((output) =>
  output.imports.filter((entry) => entry.external).map((entry) => entry.path),
))].sort()
assertCoreDashboardHooks(result.outputFiles[0].text)

const output = path.join(core, "screens.js")
const generated = [
  "// Generated by scripts/build-core-commerce.mjs from the MIT Medusa admin screens.",
  "// Copyright (c) 2021 Medusa. See the adjacent LICENSE.",
  result.outputFiles[0].text,
].join("\n")
if (process.argv.includes("--write")) {
  await writeFile(output, generated)
  await writeFile(path.join(core, "commerce-permissions.ts"), permissionSource)
  const upstream = JSON.parse(await readFile(path.join(dashboard, "upstream/dashboard.json"), "utf8")).upstream
  if (upstream.version !== "2.23.1") throw Error("Core commerce requires Dashboard2.23.1 source provenance")
  const inputs = {}
  for (const file of Object.keys(result.metafile.inputs).sort()) {
    if (file === "core-commerce.ts") continue
    const absolute = path.resolve(root, file)
    const label = absolute.startsWith(native + path.sep) ? "dashboard/src/" + path.relative(native, absolute) : path.relative(root, absolute)
    inputs[label] = createHash("sha256").update(await readFile(absolute)).digest("hex")
  }
  await writeFile(path.join(core, "../../../upstream/commerce-screens-2.23.1.json"), JSON.stringify({
    upstream, entries, draftScreens, inputs,
    draft_items_save_adapter: { tool: "scripts/native-draft-items-save.mjs", sha256: createHash("sha256").update(await readFile(path.join(root, "scripts/native-draft-items-save.mjs"))).digest("hex") },
    draft_promotions_adapter: { tool: "scripts/native-draft-promotions.mjs", sha256: createHash("sha256").update(await readFile(path.join(root, "scripts/native-draft-promotions.mjs"))).digest("hex") },
    output: { path: "src/admin/commerce/screens.js", sha256: createHash("sha256").update(generated).digest("hex") },
    tool: "scripts/build-core-commerce.mjs",
    actor_disclosure_adapter: {
      tool: "scripts/native-activity-actor-disclosure.mjs",
      sha256: createHash("sha256").update(await readFile(path.join(root, "scripts/native-activity-actor-disclosure.mjs"))).digest("hex"),
      behavior: "A forbidden optional activity actor is omitted; event content/timestamp and all other native errors/permissions remain",
    },
    scope: "MIT native screens with Company space, host permissions/context, auth/cache/storefront and lifetime adapters; not byte-identical upstream",
  }, null, 2) + "\n")
}
if (process.argv.includes("--check") && (await readFile(output, "utf8") !== generated || await readFile(path.join(core, "commerce-permissions.ts"), "utf8") !== permissionSource)) {
  throw Error("Core admin snapshot is stale. Regenerate it with --write.")
}

console.log(JSON.stringify({ entries, dependencies, files:Object.keys(result.metafile.inputs).length, bytes:result.outputFiles[0].contents.length }, null, 2))
