> Launch candidate 1.2.0: final archive/dependency/native/browser/registry reseal is pending. Historical 1.0.5 receipts do not qualify this version. Registry availability is unverified.

# Install Core 1.1.0-alpha.3

[Reference](index.md) · [Compatibility](compatibility.md) · [Operations](operations.md)


The only prerequisite for installing Core is a working Medusa application. The supported Medusa version is **2.23.1**. To prepare that application, use the official Medusa guides: [installation](https://docs.medusajs.com/resources/create-medusa-app) and [configuration](https://docs.medusajs.com/learn/configurations/medusa-config).

## Install and register Core

From the backend directory:

After npm registry confirmation only:

```sh
npm install @mantajs/core@1.1.0-alpha.3
```

Add this entry to the `plugins` array in `defineConfig` in `medusa-config.ts`. Create the array if it does not exist. Preserve the application’s other plugins, modules, providers and options:

```ts
{ resolve: "@mantajs/core", options: { commerce: { mode: "mixed" } } }
```

Declare `commerce.mode` explicitly as `mixed` or `b2b_only`; there is no default. This code configuration is loaded at startup, so apply mode changes through the deployment configuration and restart/rebuild the affected backend and storefront. Database rows and environment flags do not override it. The package provides modules, migrations, routes and Admin pages. The **Companies** directory requires native Search and an initialized `b2b_company` index. Medusa 2.23.1 configures PostgreSQL Search by default; keep that module enabled and its normal indexing/event processing running. In the default setup, `db:migrate` creates the index and shared/worker startup fills it automatically in the background. Allow initialization to finish and inspect Search logs for errors; the manual reindex script is for recovery or explicit reindexing, not a required first-install step. With Search disabled, the directory fails rather than falling back to an unindexed list. This does not require an additional Core-specific provider or a separately configured worker in the default shared application. See [Search operations](operations.md#company-search) for custom deployments and index recovery.

## Migrate and start

Before the first migration on a database containing data, back up and restore it in isolation, then rehearse the upgrade as described in [operations](operations.md#migrate-a-fresh-or-existing-database).

```sh
npx medusa db:migrate
npx medusa build
npx medusa develop
```

Open the Admin and sign in with a merchant User account. Core Company pages are available in the native Medusa Admin. Your application retains its own storefront.

## Prepare the first order

1. In Medusa, configure a region and its currency.
2. Prepare the catalog: products, variants, prices and stock. Make these products available in the sales channel used by your storefront. The default native Admin has a [documented product-creation accessibility limitation](compatibility.md#native-admin-product-creation-limitation); pointer interaction may still work.
3. Configure shipping options and payment methods.
4. Open **Companies** and create a company with that currency and its billing address.
5. In **Buyers**, use **Add existing customers** to authorize an existing Customer account. **Create buyer** creates only a guest contact, without a store account or login. See [Buyer contracts](api.md#buyer-contact-and-store-account).
6. From the company detail page, create a draft order, add products and shipping, then enter the contact email and shipping phone before converting it to an order. To connect your storefront afterward, see the [Company journey](use-cases.md#first-company-registration-and-store-checkout) and [API contracts](api.md).

**Dashboard 1.0.5 is the optional matching candidate.** It organizes navigation for the same pages in B2B-only or mixed commerce. Follow its installation guide to wrap existing `admin` options with `withB2BDashboard`; it is not added to the `plugins` array and adds no migration.

## Configuration and upgrades

Company invitations need an email transport and a storefront acceptance page. Core supplies the rendered invitation subject and HTML. On Medusa Cloud, leave custom email providers unconfigured to use automatic Medusa Emails; external recipients require a verified sender domain and a permitted `MANTA_EMAIL_FROM`. Outside Cloud, configure a native email provider, such as the optional `@mantajs/core/notification-resend` export, before enabling invitation email delivery. The generated backend selects Resend only when both `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are configured. Configure the acceptance URL and enable delivery in **B2B → Invitations**. See the [complete email prerequisites and Resend configuration](admission.md#native-email-notifications). Local link handoff or captured notifications do not verify external delivery.

- Set `admin.storefrontUrl` to the storefront origin for customer payment links, then verify that the target route exists. Preserve this option when using Dashboard.
- See [operations](operations.md) for search, workers, migrations and recovery of interrupted operations. Before upgrading, back up the database and read the [release notes](release.md); some older rollbacks do not restore deleted data.
- See [extensions](extensions.md) to customize behavior and [compatibility](compatibility.md) for composition limits and embedded-source notices.

## Enterprise/RBAC reference

This licensed profile requires separate qualification and is not qualified with community Dashboard. If the optional RBAC module is present, the `create-b2b-policies` migration creates eight CRUD policies for `b2b_company` and `b2b_company_group`, without roles or user assignments; without RBAC it does nothing. If RBAC is added after Core migrations:

```sh
npx medusa exec ./node_modules/@mantajs/core/.medusa/server/src/migration-scripts/create-b2b-policies.js
```

Assign policies through native mechanisms and verify allowed and denied access. Type augmentation and its limits are described in [extensions](extensions.md).
