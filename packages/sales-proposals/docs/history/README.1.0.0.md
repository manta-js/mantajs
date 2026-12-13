> Historical notes relocated into this candidate’s history. Local links open the current reference for navigation; use the original version’s registry archive for its exact documentation and behavior.

> Published runtime: `@mantajs/sales-proposals@1.0.0`. Documentation revision2. [Distribution identity](https://mantajs.com/releases/sales-proposals/1.0.0/r2/distribution.json). Install the runtime from npm. These docs describe that runtime and do not install or activate another plugin.

# Sales Proposals

Merchant-initiated commercial offers from native Company drafts. The backend negotiation engine is included in Manta Core 1.0.4. This plugin adds its business capability and native Admin screens; it requires no separate engine package.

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

Keep one Core entry when installing both facades. Do not register the former `@b2b/proposition-management` plugin with Core 1.0.4. No native file patch or postinstall rewrite is required. Documents and payment integrations remain optional.

Read [the offline reference](../index.md), [installation and upgrade](../installation.md), [API](../api.md), [security](../security.md) and [compatibility](../compatibility.md). The installation page starts with the published npm command. Read the distribution identity for exact archive and runtime qualification scope.
