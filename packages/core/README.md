> Unreleased `main` candidate: `@mantajs/core@1.1.0`. Company admission, invitation identity linking and B2B-only Store enforcement described here belong to this candidate. This work has not been published. The older 1.0.5 distribution manifests remain historical references, not the identity of this candidate.

# Manta Core

`@mantajs/core` adds company purchasing accounts to Medusa. Customers keep their personal accounts and can also buy for several companies. Active buyers in a company share its carts, addresses and order history. Pricing, promotions, orders, payments, taxes and inventory continue to use native Medusa modules.

Core is useful when purchasing accounts must outlive individual employees: a colleague can finish a shared cart, and the company keeps its order history when a buyer leaves. The storefront selects the personal or company context explicitly for each request.

The [shared negotiation engine](docs/negotiation/index.md) and server-owned Company promotion context live in Core. Optional Quotation/Sales Proposals supply their own business UI and enable their origins; neither owns a second engine.

Start with [installation and configuration](docs/installation.md), then check [compatibility](docs/compatibility.md). The reference documentation is included in the installed package.

## Requirements

Use an existing Medusa **2.23.1** application. See the official Medusa [installation](https://docs.medusajs.com/resources/create-medusa-app) and [configuration](https://docs.medusajs.com/learn/configurations/medusa-config) documentation to create one.

## Install

From the Medusa backend directory:

```sh
npm install @mantajs/core@1.0.5
```

Add Core to the existing `plugins` array in `medusa-config.ts`, preserving the application's other configuration:

```ts
{ resolve: "@mantajs/core", options: {} }
```

The package includes modules, migrations, routes, workflows and Admin pages. Before the first migration on a database containing data, back up and restore it in isolation, then rehearse the upgrade as described in [operations](docs/operations.md#migrate-a-fresh-or-existing-database).

Migrate, build and start the application:

```sh
npx medusa db:migrate
npx medusa build
npx medusa develop
```

Your storefront connects its own screens to the B2B APIs. The native Medusa Admin displays Core's pages. **Manta Dashboard is optional** and arranges those same pages. For absolute payment links, configure `admin.storefrontUrl` and provide the corresponding payment route in your storefront. See [installation](docs/installation.md) for details.

## Place the first company order

1. Configure a region and its currency in Medusa.
2. Add products and variants, configure prices and stock, and associate them with the sales channel you use. The default native Admin has a [documented product-creation accessibility limitation](docs/compatibility.md#native-admin-product-creation-limitation); pointer interaction may still work.
3. Configure the application's shipping options and payment providers.
4. In **Companies**, create a company with that currency and its billing address.
5. In **Buyers**, use **Add existing customers** to authorize an existing Customer account for company purchases. **Create buyer** creates a guest contact without a store account or login. See [Buyer contracts](docs/api.md#buyer-contact-and-store-account).
6. From the company detail page in Admin, create a draft order, add products and shipping, then enter the contact email and shipping phone before converting it to an order. Connect your storefront afterward using the [Store integration recipe](docs/use-cases.md#first-company-registration-and-store-checkout).

The buyer retains their personal Customer account and purchases. The company retains its addresses and history when its membership changes. [Merchant APIs](docs/api.md) also support placing orders on behalf of a company.

## Contract details

- Company has no `email` or `phone` field. Supply the order email explicitly and the phone through the address or transaction. Completion requires both.
- CompanyGroups represent commercial audiences. They have no parent-child hierarchy or inherited permissions.
- `GET /admin/orders` and `POST /admin/orders/export` list personal orders for all consumers. Use `/admin/b2b/orders` for company orders. Their details and actions use `/admin/b2b/orders/:id` and `/admin/b2b/draft-orders/:id`. Native `/admin/orders/:id` and `/admin/draft-orders/:id` return 404 for company orders and drafts.
- `GET /admin/b2b/orders` and `GET /admin/b2b/companies/:company_id/orders` follow the native `GET /admin/orders` list contract: explicit or `+`/`-` fields, filters, `q`, sorting and `count`. They add `company_id` on the collection, `email` and `display_id` filters, cap `limit` at 100, and include `b2b_context` and `company` on each order. The default limit matches the native validator, 15. Filtering by `email` does not select it in the response: add `fields=+email` to read it.
- `GET /admin/b2b/draft-orders` and `GET /admin/b2b/draft-orders/:id` also include `b2b_context` and `company`. The company name comes from the stored snapshot; the current company fills in a missing snapshot name only.
- `/admin/reservations` excludes company order lines. `/admin/b2b/reservations` uses the native handlers and validators for attributed company lines. Writes require a confirmed order, and updates cannot change the line.
- Privileged backend primitives do not authorize their callers. Preserve native route checks and authorization for direct access by ID.
- The [migration guide](docs/operations.md) describes dropped columns whose rollback cannot restore their values. Back up and rehearse before migrating data you intend to keep.
- Cart-to-Draft accepts an optional `customer_id` identifying an active buyer in the company. A partial operation with an already-created Order returns HTTP 409 and preparation state `needs_recovery`; retries do not complete it automatically.

Read the [reference](docs/index.md) before extending a flow. See the [1.0.5 release notes](docs/release.md) for changes and upgrade instructions.

## References

[Integration recipes](docs/integration-recipes.md) · [HTTP API](docs/api.md) · [Extensions](docs/extensions.md) · [Agent instructions](docs/agents.md) · [Operations](docs/operations.md) · [Adoption](docs/adoption.md).

## License

[MIT](LICENSE). Native-derived Admin components retain the [Medusa license and source records](upstream/README.md).

### Candidate 1.1: reviewed company access

This unpublished candidate introduces [company admission and employee invitations](docs/admission.md). Store self-registration creates a pending request by default, with no Company or active Buyer. Merchant approval prepares an invitation; native Customer authentication and explicit acceptance activate membership. Settings also support immediate access to a new Company or merchant invitations only. Email delivery is disabled until a native provider, template and acceptance URL are configured. Consumers of POST `/store/b2b/me/companies` must handle policy-dependent 202 `{admission_request}` or 201 `{admission_request,company,buyer}`; invitation-only policy refuses new intake. Invited recipients can claim an existing native guest Customer before logging in and explicitly accepting.
