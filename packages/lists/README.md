# @mantajs/lists

[Coordinated Beta features and migration limits](docs/beta-1.md)

Suite candidate: `@mantajs/lists@1.1.0-alpha.3` for Medusa 2.23.1; not published or generally qualified by this offline guide.

Start with the [offline guides and reference](docs/index.md), including [English](docs/guide.en.md) and [French](docs/guide.fr.md) functional guides.

Medusa 2.23.1 / Manta Core 1.1.0-alpha.3 plugin. Register `@mantajs/lists` in plugins and `@mantajs/lists/modules/lists` as `lists` module; run native Medusa migrations.

Lists hold variant references and quantities only. Personal wishlists belong to one Customer in the personal B2C workspace; Company lists are shared by its currently active Buyers in the Company workspace. Product lists are merchant-prepared templates available only in the Company workspace; they can be independently copied into Company lists or added directly to a Company cart. No public links exist.

Store API requires native authenticated Customers. Personal requests explicitly include `?context=personal`; Company requests use `/store/b2b/companies/:company_id/lists`. Collection GET/POST; `/:id` GET/POST/DELETE; `/:id/items` POST (`variant_id`, `quantity`); `/:id/items/:item_id` POST (`quantity`)/DELETE; `/:id/copy` POST (`title`); `/:id/cart-intents` POST (`intent_id` UUID, `cart_id`, optional distinct `item_ids`) for retryable gestures; legacy `/:id/cart` POST remains additive without deduplication. An omitted selection transfers every line. Published Product lists appear at `/store/b2b/companies/:company_id/list-templates` and use the Company detail/copy/cart routes by ID. Personal context cannot read or copy templates or add them to a personal cart.

Cart transfer sends variant/quantity to the native batch workflow, refreshing prices, inventory and purchase policies. Errors reject the batch; no partial success is reported. The destination must match the explicit context and publishable sales channel. A source list is unchanged by cart operations.

Admin routes `/admin/lists` and `/admin/lists/:id` expose all scopes under native unscoped `store:read`/`store:update` policies. Creation accepts `scope`, `title`, corresponding `customer_id`/`company_id`, optional `published` (templates only). Detail POST accepts title/publication. Admin items routes mirror Store item writes. `/admin/lists/settings` GET/POST accepts `enabled`, `personal_enabled`, `company_enabled`, `templates_enabled`. Disabled usages retain data and block Store access.

Lists may contain unavailable/deleted variants; add-to-cart reevaluates them and reports the native failure. Unique active variant per list; quantity is a positive integer up to 10000. List detail loads all lines; cart transfer accepts all lines or an explicit selection. Collection pagination uses `limit` (1..100, default 50) and `offset`.

Lists registers its capabilities during native Medusa workflow discovery, after its module and Core have loaded. Installation fails if either prerequisite is missing. Personal cart authorization is revalidated under the native cart lock before invoking the native batch workflow; no second validation hook replaces Core purchase guards.

Backend callers can import `addPersonalListToCartWorkflow` from `@mantajs/lists/workflows`. This is a privileged workflow: HTTP callers must authenticate the Customer and supply trusted publishable sales channel IDs.

The optional `tests/postgres.integration.mts` suite requires `LISTS_TEST_DATABASE_URL` pointing to an isolated disposable database and the package build. It checks native module bootstrap, migrations, independent copies, transaction rollback and preservation after migration replay.

Admin Company lists are at `/app/company-lists`; merchant Product lists are at `/app/product-lists`. The generic `/app/lists` entry remains compatible under its existing all-scope native permissions. Settings remain at `/app/settings/lists`. The FR/EN list uses native type/publication filters, searchable Company and personal Customer filters (20 options per request), title/ID search, sorting and pagination (20 rows), with named owners and current product variants in list details. Owner names are plain text; the row opens its list. Native drawers manage creation, titles, quantities and template publication; native confirmation protects deletion. Settings independently control global, personal, Company and template usage. Merchant access follows the same native `store:read` / `store:update` policies as the API. Owner and variant pickers also respect the native resource read permissions.

No publication, deployment or full connected cart acceptance is claimed by this package.

The optional browser component suite (`npm run test:ui`) requires `LISTS_CHROMIUM` and `LISTS_UI_PROOF_DIR`. It mounts the actual Medusa UI and Lists routes against controlled HTTP fixtures to verify permissions, row navigation, plain owner names, filters, CRUD, settings and French labels. It does not replace acceptance against a connected backend/storefront.

Storefront capability bootstrap: `GET /store/lists-settings`, protected by the native publishable API key, requires no Customer/Admin session. It returns only `{settings:{enabled,personal_enabled,company_enabled,templates_enabled}}` with `Cache-Control: no-store`; it remains available when usage is disabled and in B2B-only mode. Display an entry only when `enabled` and its usage toggle are both true. Saved-list content APIs retain Customer authentication and their explicit personal/Company context.

[Durable Cart gestures](docs/cart-intents.md) require native Redis workflow/locking providers. Keep one UUID across retries; 202 pending is unconfirmed and must be reconciled, never treated as success. The configured replay window is24h.
