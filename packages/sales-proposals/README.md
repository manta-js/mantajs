> Suite candidate `@mantajs/sales-proposals@1.1.0-alpha.3`, requiring exact `@mantajs/core@1.1.0-alpha.3`. This is an offline candidate, not an npm publication receipt.

[Coordinated Beta features and migration limits](docs/beta-1.md)

# Sales Proposals

Merchant-initiated commercial offers from native Company drafts. The backend negotiation engine is included in Manta Core 1.1.0-alpha.3. This plugin adds its business capability and native Admin screens; it requires no separate engine package.

## Quickstart

Use an existing Medusa 2.23.1 application with PostgreSQL, native locking and configured catalogue/region/tax/shipping/payment providers. Node 24.14.1/npm 11.21.3 are the qualification toolchain. Before npm publication, set CORE_ARCHIVE and FACADE_ARCHIVE to the absolute archive paths in the distribution receipt:

```sh
npm install --strict-peer-deps "${CORE_ARCHIVE:?Set CORE_ARCHIVE}" "${FACADE_ARCHIVE:?Set FACADE_ARCHIVE}"
```

Merge into the existing `medusa-config.ts` plugins array:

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

Keep one Core entry when installing both facades. Do not register the former `@b2b/proposition-management` plugin with Core 1.1.0-alpha.3. No native file patch or postinstall rewrite is required. Documents and payment integrations remain optional.

Read [the offline reference](docs/index.md), [installation and upgrade](docs/installation.md), [API](docs/api.md), [security](docs/security.md) and [compatibility](docs/compatibility.md). The installation page identifies the matched candidate versions and distinguishes local archives from registry availability. Read the final release receipt for exact archive and qualification scope.
