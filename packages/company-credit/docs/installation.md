> Unpublished candidate. Public npm availability and final archive/native/browser qualification are pending. Manual install commands below apply only after registry confirmation; authorized local archive recipes are qualification-only.

# Installation and configuration

Unpublished candidate: use only the exact qualified archives supplied by your
integrator. These names and versions are not an npm availability claim.

Requires the Core 1.1.0-alpha.3 launch implementation, Medusa/framework/Admin SDK 2.23.1,
UI 4.3.1, the package's declared React peers, PostgreSQL and native locking. Keep
one Core instance; preserve the host database, secrets and existing providers.

```sh
npm install --strict-peer-deps /absolute/path/to/qualified/mantajs-core-1.1.0.tgz /absolute/path/to/qualified/mantajs-company-credit-1.1.0-alpha.3.tgz
```

Merge into medusa-config.ts:

```ts
import { companyCreditExtension } from "@mantajs/company-credit/workflows"

plugins: [
  { resolve: "@mantajs/core", options: { extensions: [companyCreditExtension] } },
  { resolve: "@mantajs/company-credit" },
]
```

Register the extension exactly once. `/lib/extension` is an alternative public
entry. The compiled plugin automatically discovers its `companyCredit` module;
`@mantajs/company-credit/modules/company-credit` is also exported for explicit
module configuration. Core must dispatch prepareCheckout, completeCheckout and
compensateCheckout, not only validatePurchase. A backend with only the old
read-only validator is not a compatible checkout composition.

```sh
npx medusa db:migrate
npx medusa build
```

Native **Settings > Company credit** (`/settings/company-credit`) enables new
selections. **Company credit** (`/company-credits`) lists accounts and movement
history. Open an account for the actual Company/currency and enter an optional
nonnegative opening credit. Positive opening credit creates a dated movement;
zero creates no financial movement. Nothing seeds a fictitious balance.
