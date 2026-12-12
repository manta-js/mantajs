> Launch candidate 1.0.6: final archive/dependency/native/browser/registry reseal is pending. Historical 1.0.4 receipts do not qualify this version. Registry availability is unverified.

# Install the local Dashboard1.0.6 candidate

[Reference](index.md) · [Compatibility](compatibility.md)

Dashboard is optional. Core already provides its Company pages in the native Medusa Admin. Add Dashboard to organise navigation for B2B or mixed B2B/B2C commerce.

The prerequisite is a functioning, supported **Medusa 2.23.1 application**. If needed, create one with [Medusa’s official project creation guide](https://docs.medusajs.com/resources/create-medusa-app). Keep its existing configuration. Install and register Core separately for Company pages and APIs, then run its normal migrations. Dashboard has no backend plugin registration or database migration of its own.

## Install and configure

After the local archive has been qualified for your isolated consumer, install its exact path from the backend directory. This example does not assert registry availability:

```sh
npm install --strict-peer-deps /absolute/path/to/mantajs-dashboard-1.0.6.tgz
```

Import the helper in `medusa-config.ts` and wrap the existing `admin` options inside `defineConfig`. Preserve their content, including any Vite callback, `backendUrl` and `storefrontUrl`. If there is no `admin` property yet, add `admin: withB2BDashboard({})`.

```ts
import { withB2BDashboard } from "@mantajs/dashboard/config"

// Inside the existing defineConfig object:
admin: withB2BDashboard({
  // Keep the existing admin options here.
}),
```

The helper selects the Dashboard for the Admin build. Existing plugin widgets, routes and settings continue to use normal Medusa discovery. `admin.disable: true` remains effective.

## Build and open the Admin

```sh
npx medusa build
npx medusa develop
```

Sign in with a merchant User. With Core installed, open **Companies**, create a company and add an existing Customer in its **Buyers** section. In **Settings → B2B → Commerce**, choose **B2C and B2B** or **B2B only** and check the navigation after reloading. The catalogue remains shared; menu visibility grants no backend permission.

## Further configuration

- Keep `admin.storefrontUrl` for customer payment links and verify the destination storefront route exists.
- Read [the walkthrough](dashboard-guide.md) for extensions, source ejection and the optional configuration CLI. The helper above is sufficient for installation.
- Read [compatibility](compatibility.md) for detailed dependency versions, the official Medusa 2.23.1 source provenance and license scope. Native feature and permission gates remain effective.
- Read [operations](operations.md) before upgrading or removing an installation, especially if you maintain an ejected copy.

This version changes Dashboard runtime as well as documentation: permitted B2B/B2C navigation, grouping of Core-owned Company settings, and Company/Company-group offer targeting. Qualify the exact rebuilt Admin assets with the matching Core and consumer dependency graph; historical runtime receipts do not qualify these changes.

The B2B settings group also contains the permitted, registered Quotation, Sales Proposals, Purchase Rules and Company Credit settings. Generic Bank Transfer and Documents entries retain their extension placement. See [settings navigation](settings-navigation.md).
