# Extensions and package entry points

Package `@mantajs/dashboard` exports the runtime entries below, including its root application entry. Use only paths present in the built archive and the adjacent declarations. This frontend package has no `.medusa/server` module, backend workflow or provider; Core owns the company backend contracts.

```json
{
  ".": {
    "types": "./dist/index.d.ts",
    "import": "./dist/app.mjs",
    "require": "./dist/app.js"
  },
  "./components": {
    "types": "./dist/components.d.ts",
    "import": "./dist/components.mjs",
    "require": "./dist/components.js"
  },
  "./hooks": {
    "types": "./dist/hooks.d.ts",
    "import": "./dist/hooks.mjs",
    "require": "./dist/hooks.js"
  },
  "./lib": {
    "types": "./dist/lib.d.ts",
    "import": "./dist/lib.mjs",
    "require": "./dist/lib.js"
  },
  "./css": {
    "import": "./dist/app.css",
    "require": "./dist/app.css"
  },
  "./config": {
    "types": "./config/index.d.ts",
    "import": "./config/index.mjs",
    "require": "./config/index.js"
  },
  "./package.json": "./package.json",
  "./docs/*": "./docs/*",
  "./llms.txt": "./llms.txt"
}
```


## Configuration signatures

```ts
type ViteConfig = Record<string, any>

export interface AdminOptions {
  disable?: boolean
  vite?: (config: ViteConfig) => ViteConfig
  [key: string] : unknown
}

export interface B2BDashboardOptions {
  /** Directory created by `b2b-dashboard eject`, relative to the project. */
  ejected?: string
  /** Project directory. Defaults to process.cwd(). */
  cwd?: string
}

export interface DashboardTarget {
  mode: "dist" | "source"
  dir: string
}

export declare function withB2BDashboard<T extends AdminOptions>(
  admin?: T,
  options?: B2BDashboardOptions
): T & { vite: (config: ViteConfig) => ViteConfig }

export declare function composeVite(
  userVite: AdminOptions["vite"],
  target: DashboardTarget
): (config: ViteConfig) => ViteConfig

export declare function createDashboardAliases(
  target: DashboardTarget
): { find: RegExp; replacement: string }[]

export declare function resolveDashboardTarget(options?: B2BDashboardOptions): DashboardTarget

export declare function b2bDashboardVitePlugin(
  target: DashboardTarget,
  aliases: { find: RegExp; replacement: string }[]
): Record<string, unknown>

export interface DraftOrderProvenance {
  upstream: { name: string; version: string; sha256: string }
  /** Adapted admin bundle, relative to the dashboard directory. */
  output: string
}

export declare function b2bDraftOrderVitePlugin(
  target: DashboardTarget,
  provenance?: DraftOrderProvenance
): Record<string, unknown>

export declare const DEDUPE: string[]
export declare const DRAFT_ORDER_ADMIN: "@medusajs/draft-order/admin"
export declare const ENTRIES: Record<string, { dist: string; source: string }>
export declare const PACKAGE_ROOT: string
export declare const PLUGIN_NAME: string
```

`withB2BDashboard(admin?,{ejected?,cwd?})` preserves host Admin options, composes user Vite first, aliases app/components/hooks/lib/css and adds dedupe. `ejected` has no default selected tree, `cwd` defaults `process.cwd()`. `admin.disable:true` passes through. The helper rejects competing aliases. Low-level alias/Vite functions above are exported for composition; prefer the helper. No backend module/workflow/provider is exported. The complete fork source baseline is the official 2.23.1 release.

## components barrel

Actual public names and source type origins; generated declarations in `dist` define their full TS signatures. Native MIT permission APIs are retained; their backend module and license gates remain native.

```ts
/**
 * Public component exports for `@medusajs/dashboard/components`.
 */

import {
  Layouts,
  CUSTOMIZE_IDS,
  LayoutComposer as LayoutComposerImpl,
  LayoutComposerProps as LayoutComposerPropsImpl,
  LayoutEntry,
} from "../components/layout-composer"

type LayoutComposerProps<TLayoutId extends Layouts, TData> = Omit<
  LayoutComposerPropsImpl<TLayoutId, TData>,
  "customizeId" | "controlSize"
>
const LayoutComposerRoot = <TLayoutId extends Layouts, TData>({
  widgetsZonePrefix,
  preferredLayoutId,
  sections,
  data,
  hasOutlet = true,
  disableWidgets = false,
}: LayoutComposerProps<TLayoutId, TData>) => {
  return (
    <LayoutComposerImpl
      widgetsZonePrefix={widgetsZonePrefix}
      preferredLayoutId={preferredLayoutId}
      sections={sections}
      data={data}
      hasOutlet={hasOutlet}
      customizeId={CUSTOMIZE_IDS.PAGE}
      controlSize="default"
      disableWidgets={disableWidgets}
    />
  )
}

export const LayoutComposer = Object.assign(LayoutComposerRoot, {
  Entry: LayoutEntry,
})

export type { LayoutComponentProps } from "../components/layout-composer/types"

export {
  ConfigurableDataTable,
  type ConfigurableDataTableProps,
} from "../components/table/configurable-data-table/configurable-data-table"

export { ActionMenu } from "../components/common/action-menu"
export type {
  Action,
  ActionGroup,
  ActionMenuProps,
} from "../components/common/action-menu"

export { ConditionalTooltip } from "../components/common/conditional-tooltip"
export { default as DisplayId } from "../components/common/display-id/display-id"
export { Form } from "../components/common/form"
export { IconAvatar } from "../components/common/icon-avatar"
export { JsonViewSection } from "../components/common/json-view-section"
export { Listicle, type ListicleProps } from "../components/common/listicle"
export {
  NoRecords,
  NoResults,
  type NoResultsProps,
} from "../components/common/empty-table-content"
export { SectionRow, type SectionRowProps } from "../components/common/section"
export {
  SidebarLink,
  type SidebarLinkProps,
} from "../components/common/sidebar-link/sidebar-link"
export { Thumbnail } from "../components/common/thumbnail"
export { KeyboundForm } from "../components/utilities/keybound-form"

export { Combobox } from "../components/inputs/combobox"
export { CountrySelect } from "../components/inputs/country-select"
export { HandleInput } from "../components/inputs/handle-input"

export {
  DataTable,
  type DataTableProps,
} from "../components/data-table/data-table"

export { DataGrid, type DataGridProps } from "../components/data-grid/data-grid"
export {
  createDataGridHelper,
  createDataGridPriceColumns,
} from "../components/data-grid/helpers"

export {
  ProductCell,
  ProductHeader,
} from "../components/table/table-cells/product/product-cell"
export {
  ProductStatusCell,
  ProductStatusHeader,
} from "../components/table/table-cells/product/product-status-cell"
export {
  SalesChannelHeader,
  SalesChannelsCell,
} from "../components/table/table-cells/product/sales-channels-cell"
export {
  VariantCell,
  VariantHeader,
} from "../components/table/table-cells/product/variant-cell"

export {
  RouteDrawer,
  RouteFocusModal,
  StackedDrawer,
  StackedFocusModal,
  useRouteModal,
  useStackedModal,
} from "../components/modals"
```

## hooks barrel

Actual public names and source type origins; generated declarations in `dist` define their full TS signatures. Native MIT permission APIs are retained; their backend module and license gates remain native.

```ts
/**
 * Public hook exports for `@medusajs/dashboard/hooks`.
 */

export {
  customersQueryKeys,
  useCustomer,
  useCustomerAddress,
  useCustomers,
  useListCustomerAddresses,
} from "../hooks/api/customers"

export {
  ordersQueryKeys,
  useOrder,
  useOrderChanges,
  useOrderPreview,
  useUpdateOrder,
} from "../hooks/api/orders"

export { useRequestOrderEdit } from "../hooks/api/order-edits"

export {
  productsQueryKeys,
  useCreateProduct,
  useDeleteProduct,
  useDeleteVariantLazy,
  useProduct,
  useProductVariants,
  useProducts,
  useUpdateProduct,
  useUpdateProductVariantsBatch,
  variantsQueryKeys,
} from "../hooks/api/products"

export {
  productVariantQueryKeys,
  useInfiniteVariants,
  useVariants,
} from "../hooks/api/product-variants"

export { promotionsQueryKeys, usePromotions } from "../hooks/api/promotions"

export { regionsQueryKeys, useRegion, useRegions } from "../hooks/api/regions"

export {
  salesChannelsQueryKeys,
  useSalesChannel,
  useSalesChannelAddProducts,
  useSalesChannelRemoveProducts,
  useSalesChannels,
} from "../hooks/api/sales-channels"

export {
  shippingOptionsQueryKeys,
  useShippingOption,
  useShippingOptions,
} from "../hooks/api/shipping-options"

export {
  pricePreferencesQueryKeys,
  usePricePreferences,
} from "../hooks/api/price-preferences"

export { storeQueryKeys, useStore } from "../hooks/api/store"

export { useUser } from "../hooks/api/users"

export {
  commerceSpaceOfRequest,
  useCommerceSpace,
  useSpacePath,
} from "../providers/commerce-space-provider"

// The B2B draft adapters wrapped around the native draft order extension.

export { useComboboxData } from "../hooks/use-combobox-data"
export { useDate } from "../hooks/use-date"
export { useDebouncedSearch } from "../hooks/use-debounced-search"
export { useQueryParams } from "../hooks/use-query-params"

export { useDataTableDateColumns } from "../components/data-table/helpers/general/use-data-table-date-columns"
export { useDataTableDateFilters } from "../components/data-table/helpers/general/use-data-table-date-filters"

export {
  useSalesChannelTableColumns,
  useSalesChannelTableEmptyState,
  useSalesChannelTableFilters,
  useSalesChannelTableQuery,
} from "../components/data-table/helpers/sales-channels"

export * from "../hooks/use-resource-permissions"
export {
  usePermissions,
  useRegisterPermissions,
  useRequiredPermissions,
  PermissionsProvider,
  PermissionsRequirement,
} from "../providers/permissions-provider"
export {
  PermissionGuard,
  type PermissionGuardProps,
} from "../components/common/permission-guard/permission-guard"
export {
  RoleGuard,
  type RoleGuardProps,
} from "../components/common/role-guard/role-guard"
export { NoPermissions } from "../routes/no-permissions/no-permissions"
```

`usePermissions()` is the native Medusa 2.23.1 hook from the shared `PermissionsProvider`. It evaluates the authenticated actor's native policy and preserves native behavior when the RBAC module is absent. Permission guards, role guards and route-loader metadata remain in the fork and in the Draft adapter. Server authorization remains mandatory. The proprietary backend modules require their own commercial license and are not qualified by this Dashboard release.

## lib barrel

Actual public names and source type origins; generated declarations in `dist` define their full TS signatures. Native MIT permission APIs are retained; their backend module and license gates remain native.

```ts
export {
  buildPermission,
  buildPermissionLookup,
  parsePermission,
  checkPermissions,
  isPermissionError,
  PermissionError,
  DEFAULT_LANDING_ROUTES,
  NO_PERMISSIONS_ROUTE,
} from "../lib/permissions"

export type {
  ActorPolicy,
  ActorRole,
  RoleMatch,
  PermissionsContextValue,
  LandingRoute,
  PermissionRequirement,
  Permission,
  PermissionResource,
  PermissionOperation,
} from "../lib/permissions"

export {
  defineCellRenderer,
  type CellRenderer,
  type CellRendererDefinition,
  type CellAlignment,
  type RenderMode,
  type BuiltInRenderMode,
} from "../lib/table/cell-renderers"

export {
  createTableAdapter,
  type TableAdapter,
} from "../lib/table/table-adapters"

export {
  defineSearchEntity,
  clearSearchEntities,
  getSearchEntity,
  getSearchEntityNames,
  hasSearchEntity,
  type SearchEntityDefinition,
  type SearchEntityShortcut,
  type SearchEntityTransform,
  type SearchLabelTranslator,
} from "../lib/search/search-entities"

export type { Keys } from "../providers/keybind-provider/types"

export {
  currencies,
  getCurrencyDecimalDigits,
  getCurrencySymbol,
  type CurrencyInfo,
} from "../lib/data/currencies"

export {
  getDecimalDigits,
  getLocaleAmount,
  getNativeSymbol,
  getStylizedAmount,
} from "../lib/money-amount-helpers"

export { formatCurrency } from "../lib/format-currency"

export { castNumber } from "../lib/cast-number"

export {
  metadataFormSchema,
  optionalFloat,
  optionalInt,
  partialFormValidation,
} from "../lib/validation"

export { AddressSchema, EmailSchema } from "../lib/schemas"

export {
  getFormattedAddress,
  getFormattedCountry,
  isSameAddress,
} from "../lib/addresses"
```

## Application types

```ts
import type { ComponentType } from "react"
import type { DashboardPlugin } from "./dashboard-app/types"

export type { Resources } from "./i18n/types"
export type { DashboardPlugin }

declare const App: ComponentType<{
  plugins?: DashboardPlugin[]
}>
export default App
```
