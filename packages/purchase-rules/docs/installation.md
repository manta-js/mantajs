# Installation

Current archive: `@b2b/purchase-rules@0.1.0`. Follow [the current compatibility matrix](compatibility.md) for the executed archive installation, backend and browser scenarios and their remaining limits. Commands below describe integration in your own host; they are not a substitute for its acceptance tests. The qualification environment uses Node 24.14.1/npm 11.21.3.


This is a local candidate, not a package already published to npm. Start with a configured Medusa application using the exact peers declared in the archive: Medusa/framework/Admin SDK 2.23.0, UI 4.3.0, React 19.3.1 and @mantajs/core 0.3.0; Node >=22.22.0. The actual compatibility receipt is described in [compatibility](compatibility.md).

Install the supplied archives without workspace links:

## Native host alignment before archive installation

In the existing Medusa application, preserve its database, HTTP and CORS configuration, then align the native peers before installing local archives:

```sh
npm install '@medusajs/framework@2.23.0' '@medusajs/medusa@2.23.0' '@medusajs/admin-sdk@2.23.0' '@medusajs/ui@4.3.0' '@medusajs/icons@2.23.0' 'react@19.3.1' 'react-dom@19.3.1' 'react-router-dom@7.18.5'
```

```sh
npm install ./b2b-core-0.3.0.tgz ./b2b-purchase-rules-0.1.0.tgz
```

Preserve existing Medusa configuration and add:

```ts
plugins: [
  { resolve: "@mantajs/core", options: {} },
  { resolve: "@b2b/purchase-rules", options: {} },
]
```

The plugin declares the `purchase_rules` module; plugin discovery loads it. Its workflow-discovery bootstrap registers the purchase validator with Core synchronously after module construction and before requests or workflow execution. Medusa 2.23 does not discover plugin-level `src/loaders`; no application registration callback or initial API read is required. A missing or incompatible Core/module rejects startup. Do not also register `purchaseRulesExtension()` in Core options: duplicate IDs are intentionally rejected. Follow the Core installation reference for its version-specific patches and commerce prerequisites; this plugin does not silently apply them.

```sh
npx medusa db:migrate
npm run build
npm run dev
```

Create an authenticated merchant User and a Company, active Buyer, native cart and products using Core. In Admin, open **Purchase rules**; choose Store/default and currency, enter a minimum and a reason, then save. Read [use cases](use-cases.md) for the complete contract. The plugin has no provider or environment-secret options. It depends on Core and PostgreSQL, not Documents, Quotation, Sales Proposals, payment terms or an email provider.

Before upgrade, back up policy rows and test fresh install plus upgrade on isolated data. Before removal, disable consumers and decide the replacement checkout policy. Uninstalling JavaScript stops enforcement; it does not remove the audit history. Migration rollback refuses to destroy nonempty history; export/archive it under an operator-approved plan rather than dropping tables blindly.


Install all required unpublished `@b2b` archives together in one archive installation command; add optional archives only for features being configured. Never use `--force` or `--legacy-peer-deps`. Contributor-only resolver/effect/AJV build workarounds are not plugin production dependencies. Keep the application lockfile and verify the archive checksum from the distribution receipt.
