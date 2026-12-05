# Installation

Release candidate: `@mantajs/sales-proposals@1.0.0` with `@mantajs/core@1.0.4`. Use a Medusa 2.23.1 application with PostgreSQL, native locking and the normal catalogue, region, tax, shipping and payment configuration. Node 24.14.1/npm 11.21.3 are the qualification toolchain; Node >=22.22.0 is a declared minimum, not a separately executed matrix.

The facade dependency and peer are `@mantajs/core:^1.0.4`. Qualification of the exact 1.0.4 composition is pending; public Dashboard 1.0.3 remains unchanged.

## Install matched packages

Before publication, set CORE_ARCHIVE and FACADE_ARCHIVE to the compatible absolute archive paths listed in the local distribution receipt:

```sh
npm install --strict-peer-deps "${CORE_ARCHIVE:?Set CORE_ARCHIVE}" "${FACADE_ARCHIVE:?Set FACADE_ARCHIVE}"
```

After the exact versions are available and verified on npm, the corresponding installation command is:

```sh
npm install --strict-peer-deps @mantajs/core@1.0.4 @mantajs/sales-proposals@1.0.0
```

Preserve your existing application configuration and add these entries to its `plugins` array:

```ts
plugins: [
  { resolve: "@mantajs/core", options: {} },
  { resolve: "@mantajs/sales-proposals", options: {} },
]
```

```sh
npx medusa db:migrate
npx medusa build
npx medusa start
```

Core includes the backend negotiation modules automatically. Do not install or register `@b2b/proposition-management` alongside Core 1.0.4: that would declare the same historical modules twice. To enable the other origin, install `@mantajs/quotation@1.0.0` and add its plugin entry. Keep one Core entry; either facade can run without the other.

The facade workflow-discovery bootstrap activates its capability before requests; callers do not register it manually. Missing or incompatible Core fails startup. Core owns shared migrations and recovery jobs; this facade introduces no duplicate ORM module. There is no native file patch or postinstall rewrite.

Align the exact required native peers from package.json, including framework/Medusa/Admin SDK/dashboard/icons/JS SDK 2.23.1, UI 4.3.1, React/React DOM within ^19.3.1 and React Router 7.18.5. Do not bypass peer resolution with --force or --legacy-peer-deps. Keep your application lockfile and verify archive checksums. Manta Dashboard 1.0.3 is optional and distinct from the native dashboard peer.

Documents, Company Payment Options, Bank Transfer and Sales Representative are optional integrations. Install only matched, separately qualified versions and configure their providers according to their own references. Installing this facade does not configure PDF renderers, email transport or a payment provider. Preserve database, Redis, File, HTTP/CORS and authentication settings.

## Upgrade and removal

Back up the database and private files. Replace the former shared-engine plugin entry with Core 1.0.4, retaining only one Core entry, then migrate and restart with the desired facade(s). Core preserves historical negotiation module identities and migrations; do not reimport or delete rows. Check the final qualification receipt for tested upgrade paths. Removing this facade disables its initiation origin and removes its UI without deleting records. Keep Core to retain the backend data. Never qualify against production data.
