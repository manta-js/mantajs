> [@mantajs/dashboard@1.1.0-beta.8](https://www.npmjs.com/package/@mantajs/dashboard/v/1.1.0-beta.8) targets Medusa 2.25.2.

[Historical beta 5 migration notes](docs/beta-5.md)

# Manta Dashboard 1.1.0-beta.8

[Guide](https://mantajs.com/docs/administration/) · [Français](https://mantajs.com/fr/docs/administration/) · [Changelog](https://mantajs.com/docs/changelog/#beta-8)

In **Sales**, open Drafts or Carts. With Sales Proposal, enabled views for Proposals, Quote requests and Assistance appear alongside them. Company admins manage Approvals in the storefront.

Optional MIT community fork of the Medusa Admin navigation, with shared catalog pages and separate B2C/B2B spaces. **Core owns the company pages, APIs and business rules.** Core also runs in the native Medusa Admin without this Dashboard.

Version **1.1.0-beta.8**, based on the official Medusa **2.25.2** Dashboard sources.
The prerequisite is a functioning, supported Medusa 2.25.2 application. Follow
[Medusa’s official project creation guide](https://docs.medusajs.com/resources/create-medusa-app)
if you need to create one. Detailed native dependency versions and the qualified
scope belong to the [compatibility reference](docs/compatibility.md).

## Install Dashboard

Use the same release of Core and Dashboard.

Keep the existing Medusa application configuration. Install the exact npm package version and retain its integrity in the application lockfile. The package needs no backend plugin registration or migration; install Core separately for Company APIs/pages.

```sh
npm install @mantajs/dashboard@1.1.0-beta.8
```

Wrap the existing `admin` options in `medusa-config.ts`:

```ts
import { withB2BDashboard } from "@mantajs/dashboard/config"
// Within the existing defineConfig object:
admin: withB2BDashboard({ /* existing admin options */ })
```

```sh
npx medusa build
npx medusa develop
```

The helper composes the host Vite callback, selects the fork and deduplicates shared providers. Preserve `admin.storefrontUrl` for customer payment links. The optional CLI installer is documented in the [Dashboard guide](docs/dashboard-guide.md).

## Optional payment presentation

An application can add provider-specific content to the native Order Payments section at Admin build time:

```ts
admin: withB2BDashboard(adminConfig, {
  orderPaymentsAdapter: "./integrations/admin/provider-payments.tsx",
})
```

The module exports a React component accepting `OrderPaymentsAdapterProps` from `@mantajs/dashboard/lib`. It calls `children({ content, paymentLabels, handledPendingSessionIds, handledPaymentIds })`. Each field is optional. Labels and action handling use exact native payment/session IDs. Refund actions remain native. The default adapter preserves the complete native payment display and actions and requires no provider plugin or Core. Applications install the selected module only in compositions containing its optional dependencies.

## Behavior and limits

- Dashboard’s Settings → B2B → Commerce type uses Core to store `mixed` or `b2b_only` on the server. Navigation visibility grants no permission.
- Native widgets, routes and settings use normal plugin discovery and share one React Query client.
- Without Core, the Company settings endpoint is absent and the native menu remains available.
- Native permission providers, route guards, SSO integration and audit pages are retained. The proprietary Enterprise backend modules still require a Medusa commercial agreement; this release does not qualify an Enterprise deployment profile.
- `npx b2b-dashboard eject` copies the editable sources and notices into the consumer; it never overwrites an existing destination.

Read [the reference](docs/index.md), [compatibility](docs/compatibility.md), [release notes](docs/release.md) and [ejection/extension guide](docs/dashboard-guide.md). Preserve [LICENSE](LICENSE), [NOTICE](NOTICE.md) and provenance in redistributions.

Dashboard groups registered Company-specific settings under **B2B** while preserving native General settings and generic extension entries. Read [settings navigation](docs/settings-navigation.md); navigation grants no additional backend permissions.

Core-generated Company order screens consume the optional `OrderPaymentsAdapter` capability exported from the host Dashboard components. The unmodified Medusa Dashboard supplies no such capability, so Core preserves its native payment presentation and actions. No Bank plugin is required by Dashboard.
