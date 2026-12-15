# Account Manager for Manta

[Coordinated Beta features and migration limits](docs/beta-1.md)

Technical package: `@mantajs/sales-representative@1.1.0-alpha.3`. The Account Manager label does not rename its module or API routes.

Native Medusa Admin users can be assigned as the single current commercial representative of a Manta Company. Order responsibility is prepared before placement and committed when the native Order is placed. It survives Company reassignment. The buyer or Admin who performed an action remains distinct from the responsible representative.

This extension adds optional My companies and My orders tracking filters through Core. It does not grant, remove or restrict native Admin permissions. Historical orders without captured attribution stay unassigned. External restricted representatives, commissions, quotas and CRM are outside V1.

This candidate requires Manta Core `^1.2.0` and Medusa `2.23.1`. Register the plugin and its module after Core in your Medusa configuration:

```ts
plugins: [{ resolve: "@mantajs/core" }, { resolve: "@mantajs/sales-representative" }],
modules: {
  b2b_core: { resolve: "@mantajs/core/modules/b2b-core" },
  sales_representative: { resolve: "@mantajs/sales-representative/modules/sales-representative" },
},
```

Run native Medusa migrations before starting the application. This migration targets a fresh installation; the unpublished advanced prototype is not an upgrade source. See [the API and lifecycle](docs/index.md).
