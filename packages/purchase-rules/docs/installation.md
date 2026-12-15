> Unpublished candidate. Public npm availability and final archive/native/browser qualification are pending. Manual install commands below apply only after registry confirmation; authorized local archive recipes are qualification-only.

# Installation

Unpublished candidate: install only the exact qualified archives supplied by your integrator. Do not treat the following future npm names as a publication receipt.

Required peers: `@mantajs/core 1.1.0-alpha.3`, Medusa/framework/Admin SDK/icons2.23.1, UI4.3.1, React19.3.1 and react-router-dom7.18.5; Node>=22.22.0. Core is a peer, never a runtime dependency that installs a second copy.

Preserve the host configuration and register both plugins:

```ts
plugins: [
  { resolve: "@mantajs/core", options: {} },
  { resolve: "@mantajs/purchase-rules", options: {} },
]
```

Run `npx medusa db:migrate`, build and restart the host. Core's launch integration must expose operation `cart.items.update` with the complete resulting `proposed_items` under its authorization/cart lock before native add/update. Core's existing purchase validation provides checkout enforcement. Source-only tests do not qualify these runtime hooks.

Workflow discovery registers the plugin extension synchronously after module construction. Do not also register the same extension in Core options. Missing registered dependencies reject startup. Module `purchase_rules` owns the two version tables. The plugin requires neither Documents nor Quotation/Sales/Company Payment Options.

Admin Settings > Purchase rules (`/settings/purchase-rules`; legacy `/purchase-rules` remains accessible) provides rule lists/product defaults and legacy order defaults/cart exceptions. Select a native product and variant for a purchase lot, or configure an order amount. Existing Company group/Company targeting uses native search and pagination. Enter a value and a reason. Legacy amount/cart exceptions retain direct target IDs. The server verifies target existence. Empty minimum inherits; amount0 disables. No fictitious bank details, seeded credit or order minimum is imposed.

Back up audit tables before upgrade. Qualify fresh migration and upgrade on isolated data; rollback refuses to destroy populated audit history. Uninstalling JavaScript stops enforcement but must not delete audit rows. See [operations](operations.md).

Before upgrading the published 1.x quantity behavior to 2.0, review [the major migration](migration-2.md). Existing product values are inherited separately by each variant; they no longer allow combined variant quantities or arbitrary quantities above a threshold.
