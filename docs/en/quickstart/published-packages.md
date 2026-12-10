---
title: "Quickstart"
lang: "en"
publicURL: "https://mantajs.com/docs/quickstart/published-packages/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/docs/quickstart.md"
---

# Quickstart

Source: https://mantajs.com/docs/quickstart/published-packages/

Install Core in your Medusa application, optionally add Dashboard, then create a company, authorise a buyer and place a first order from the merchant Admin.

<a id="before-you-start"></a>
## Before you start

You need a working Medusa application. If you haven’t created one yet, follow [Create Medusa App](https://docs.medusajs.com/resources/create-medusa-app). Check the [supported versions](../compatibility.md) before installing.

<a id="1-install-core"></a>
## 1. Install Core

<a id="1-install-core-0"></a>
### Install the package

In your Medusa application directory, run:

```bash
npm install @mantajs/core@1.0.5
```

<a id="1-install-core-3"></a>
### Register Core

In `medusa-config.ts`, add Core to the `plugins` array inside `defineConfig`. Create the array if needed and keep your other entries. Core has no mandatory configuration options. The excerpt below shows where it belongs; merge it into your existing configuration.

medusa-config.ts

```typescript
// medusa-config.ts
import { defineConfig } from "@medusajs/framework/utils"

module.exports = defineConfig({
  // Keep your existing application configuration here.
  plugins: [
    // Keep your other plugins here.
    { resolve: "@mantajs/core", options: {} },
  ],
})
```

<a id="1-install-core-6"></a>
### Run the migrations

Before the first migration of an existing database, back it up, restore it in isolation and test the migration on that copy. Preserve the application configuration and other plugins.

Create Core’s database tables and module links (relationships between Core records and native Medusa records):

```bash
npx medusa db:migrate
```

Core supplies the private `b2b_company` index for the Companies directory. Medusa 2.23.1 enables PostgreSQL Search by default: normal `db:migrate` creates the index, then shared/worker startup fills it in the background. No additional Core-specific configuration or first-install reindex script is required. Keep Search enabled and check initialization errors; disabling it breaks the directory. This private Admin index must not be exposed through Store.

<a id="2-install-dashboard"></a>
## 2. Install Dashboard (optional)

Dashboard is optional: Core’s company pages also work in the native Medusa Admin. Install Dashboard for its B2B or mixed navigation.

<a id="2-install-dashboard-1"></a>
### Install the package

```bash
npm install @mantajs/dashboard@1.0.4
```

<a id="2-install-dashboard-3"></a>
### Configure the Admin

Import `withB2BDashboard` in `medusa-config.ts`. This configuration function takes your existing `admin` options and selects Manta Dashboard for the build. Pass those options inside `defineConfig`, keeping any Vite function, `backendUrl` and `storefrontUrl`. If there is no `admin` property, add `admin: withB2BDashboard({})`.

medusa-config.ts

```typescript
// medusa-config.ts
import { defineConfig } from "@medusajs/framework/utils"
import { withB2BDashboard } from "@mantajs/dashboard/config"

module.exports = defineConfig({
  // Keep your existing application configuration and plugins here.
  admin: withB2BDashboard({
    // Keep your existing admin options here.
  }),
})
```

Dashboard replaces the Admin during the build. Do not add it to `plugins`; it has no database migration.

Use the Dashboard version matching your Core version; see [compatibility](../compatibility.md).

<a id="3-build-and-start"></a>
## 3. Build and start

Build the application, then start the development server:

```bash
npx medusa build
npx medusa develop
```

Open your usual Medusa Admin URL (`http://localhost:9000/app` with the default local setup) and sign in. Core’s company pages, such as **Companies**, appear in the Admin menu. Dashboard organises these entries according to the commerce mode.

<a id="4-first-company-order"></a>
## 4. First company order

Your store needs its usual Medusa settings: a region and currency, a sales channel, priced products with stock, shipping and payment. If needed, use the [Medusa Merchant Guide](https://docs.medusajs.com/user-guide).

In the default native Admin without Dashboard, product creation has an [accessibility limitation](../core/compatibility.md); pointer-based creation remains possible.

> These screenshots use Dashboard’s B2B navigation. Without Dashboard, open Core’s own Companies entry in the native Admin.

![Unfiltered Companies list showing Company A and Company B, with the Employees column and Create company button.](https://mantajs.com/docs/images/core-companies-1.0.3-dashboard.png)

Companies directory with synthetic Company A and Company B. Manta Core 1.0.3 and Dashboard 1.0.3 on Medusa 2.23.1. The list retains its **Employees** column.

1. Open Core’s **Companies** entry in the Admin and create a company with its billing address and currency. Choose the currency of an existing region. With Dashboard, Companies appears in the B2B navigation.
2. On the company page, open **Buyers** and choose **Add existing customers**. Search for and select the customer who already has a store account. This adds their buyer membership for the company.
3. Open Core’s **Draft Orders** entry and create a draft for this company. With Dashboard, drafts are under B2B **Orders**. Choose a region in the company’s currency and a sales channel, add an in-stock priced variant, then select shipping.
4. Enter a contact email and delivery phone number, then convert the draft into an order. Open the order and check its company and totals. Continue with Medusa’s usual payment and fulfilment steps.

**Create buyer** creates a guest contact, not a store login or invitation. To authorise an existing store account, use **Add existing customers**. Registering later with the same email does not automatically transfer the guest contact’s membership.

![Company A details with Buyers, Create buyer, Add existing customers, a registered buyer and shared shipping address.](https://mantajs.com/docs/images/core-company-buyers-1.0.3-dashboard.png)

Company A with the **Buyers** card and its **Create buyer** and **Add existing customers** actions. Manta Core 1.0.3 and Dashboard 1.0.3 on Medusa 2.23.1; synthetic data.

The **Account** column reflects native `has_account`: **Registered** for true, **No store account** for false, and — when absent. Adding a guest contact does not create authentication credentials. Company membership is managed on this Company page, without a separate membership widget on the Customer profile.

<a id="5-choose-your-commerce-mode"></a>
## If you installed Dashboard: choose a commerce mode

With Manta Dashboard installed, open **Settings → Commerce**. Select **B2C and B2B** for personal and company commerce, or **B2B only** for company purchasing. Both modes use the same Medusa catalogue, inventory, taxes and fulfilment. Core stores the mode; Dashboard uses it to organise navigation.

The mode changes Admin navigation and Store access: `b2b_only` closes the native public catalog and personal checkout while preserving identity, admission and invitation bootstrap. Company purchases still require current Buyer authorization. See [Commerce modes](../dashboard/commerce-modes.md).

<a id="next"></a>
## Next

[Understand companies and buyers](../core/concepts.md)

[Connect your storefront with the Core API](../core/api.md)

[Configure Dashboard commerce modes](../dashboard/commerce-modes.md)

<a id="build-with-agents"></a>
## Develop with AI

Connect your development assistant to the Manta MCP to use the documentation while you build. Your assistant can find installation guides, APIs and examples for your integration.

In your assistant’s MCP settings, add an HTTP server named `manta` with this URL:

Manta MCP

```text
https://mantajs.com/mcp
```

Once connected, ask it for example:

“Help me install Manta Core in my Medusa application using the Manta documentation.”
