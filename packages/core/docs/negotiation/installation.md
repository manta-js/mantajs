# Install negotiation in Core 1.1.0-alpha.3

[Reference](index.md) · [Core installation](../installation.md) · [Operations](operations.md)

The engine is included in Core. Do not separately install/register `@b2b/proposition-management`: that would duplicate shared modules, guards and workflows.

<a id="préparer-lapplication"></a>
## Prepare the application

Use a working Medusa 2.23.1 application with PostgreSQL, native locking and its configured region/currency, catalogue, stock, tax, shipping and payment providers. Preserve File, Redis, CORS and authentication settings. See [exact peers](compatibility.md). Node 24.14.1/npm 11.21.3 are qualification targets; the declared Node minimum is not a tested version matrix.

The commands below target launch candidate versions. Verify registry availability first; use exact qualified archives before publication. Install the packages below only when available. The source monorepo is not needed; preserve the existing application configuration.

## Core alone

```sh
npm install --strict-peer-deps @mantajs/core@1.1.0-alpha.3
```

Add only Core to the existing plugins array:

```ts
plugins: [
  { resolve: "@mantajs/core", options: { commerce: { mode: "mixed" } } },
]
```

The backend is present without negotiation UI or active initiation origins. Existing Company interfaces remain available. A backend plugin can use the [extension contract](extensions.md).

<a id="quotation-etou-sales-proposals"></a>
## Quotation and/or Sales Proposals

Install exact candidate facade 1.1.0-alpha.3 with Core 1.1.0-alpha.3 (exact `1.1.0-alpha.3` dependency/peer):

```sh
npm install --strict-peer-deps @mantajs/core@1.1.0-alpha.3 @mantajs/quotation@1.1.0-alpha.3
```

```ts
plugins: [
  { resolve: "@mantajs/core", options: { commerce: { mode: "mixed" } } },
  { resolve: "@mantajs/quotation", options: {} },
]
```

For Sales Proposals alone, install @mantajs/sales-proposals@1.1.0-alpha.3 and `@mantajs/sales-proposals` entry. For both, install all three npm packages together and declare each once after Core. There is no separate engine entry.

```sh
npx medusa db:migrate
npx medusa build
npx medusa start
```

Each facade supplies its menus/editors and enables its origin. Missing capabilities refuse their origins. Registered Quotation and Sales Proposals capabilities determine their respective initiation origins; historical database flags do not override this composition. Remove an origin from code and restart/rebuild to disable new initiation without closing existing records. Compatibility GET routes report the effective origins; POST `/admin/b2b/quote-settings` returns HTTP 409 with `configuration_managed_in_code`.

<a id="intégrations-facultatives"></a>
## Optional integrations

Company Payment Options and Bank Transfer provide extended terms; negotiation also works without them. Core-only confirmation converts the native draft without configuring a PSP or an extended schedule. The payment display still reads the native linked Order. Configure Documents/providers/templates through [Documents](documents.md), and explicit email delivery through [Notification](delivery.md). Use separately matched and qualified integration versions, never `--force` or `--legacy-peer-deps`. Optional Manta Dashboard 1.0.4 is updated and needs its own composition check.

For migration from the separate engine, see [operations](operations.md#upgrade-from-the-separate-engine). Rehearse upgrades on synthetic/copied data, never qualify on production data.
