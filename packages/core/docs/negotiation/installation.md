# Install negotiation in Core 1.0.4

[Reference](index.md) · [Core installation](../installation.md) · [Operations](operations.md)

The engine is included in Core. Do not separately install/register `@b2b/proposition-management`: that would duplicate shared modules, guards and workflows.

<a id="préparer-lapplication"></a>
## Prepare the application

Use a working Medusa 2.23.1 application with PostgreSQL, native locking and its configured region/currency, catalogue, stock, tax, shipping and payment providers. Preserve File, Redis, CORS and authentication settings. See [exact peers](compatibility.md). Node 24.14.1/npm 11.21.3 are qualification targets; the declared Node minimum is not a tested version matrix.

Qualification of this candidate is pending. Before npm publication, use the exact local archives identified by the final receipt, without requiring the source monorepo.

## Core alone

```sh
npm install --strict-peer-deps "${CORE_ARCHIVE:?Set CORE_ARCHIVE to the Core 1.0.4 candidate archive}"
```

Add only Core to the existing plugins array:

```ts
plugins: [
  { resolve: "@mantajs/core", options: {} },
]
```

The backend is present without negotiation UI or active initiation origins. Existing Company interfaces remain available. A backend plugin can use the [extension contract](extensions.md).

<a id="quotation-etou-sales-proposals"></a>
## Quotation and/or Sales Proposals

Install compatible facade 1.0.0 archives together with Core 1.0.4 (`^1.0.4` dependency/peer):

```sh
npm install --strict-peer-deps "${CORE_ARCHIVE:?Set CORE_ARCHIVE}" "${QUOTATION_ARCHIVE:?Set QUOTATION_ARCHIVE}"
```

```ts
plugins: [
  { resolve: "@mantajs/core", options: {} },
  { resolve: "@mantajs/quotation", options: {} },
]
```

For Sales Proposals alone, substitute its archive and `@mantajs/sales-proposals` entry. For both, install all three archives together and declare each once after Core. There is no separate engine entry.

```sh
npx medusa db:migrate
npx medusa build
npx medusa start
```

Each facade supplies its menus/editors and enables its origin. Missing capabilities refuse their origins. Without persisted settings, installed origins permit initiation; an explicit false remains respected. Disabling initiation does not close existing records.

<a id="intégrations-facultatives"></a>
## Optional integrations

Company Payment Options and Bank Transfer provide extended terms; negotiation also works without them. Core-only confirmation converts the native draft without configuring a PSP or an extended schedule. The payment display still reads the native linked Order. Configure Documents/providers/templates through [Documents](documents.md), and explicit email delivery through [Notification](delivery.md). Use separately matched and qualified integration versions, never `--force` or `--legacy-peer-deps`. Optional Manta Dashboard 1.0.3 is unchanged and needs its own composition check.

For migration from the separate engine, see [operations](operations.md#upgrade-from-the-separate-engine). Rehearse upgrades on synthetic/copied data, never qualify on production data.
