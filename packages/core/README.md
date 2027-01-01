# Manta Core

[Guide](https://mantajs.com/docs/companies-access/) · [Français](https://mantajs.com/fr/docs/companies-access/) · [Changelog](https://mantajs.com/docs/changelog/#beta-8)

[Sales Proposal](https://mantajs.com/docs/plugins/sales-proposals/) and [Approvals](https://mantajs.com/docs/plugins/approvals/) can each run with Core independently. Core locks individual carts during checkout. With Approvals enabled, an additional [budget check](https://mantajs.com/docs/reference/store-api/#purchase-approvals) covers all carts of the same member in a company.

[Historical beta 5 migration notes](docs/beta-5.md)

`@mantajs/core` makes a company a purchasing account in Medusa. People keep their own logins, can buy for several businesses and share each company's carts, addresses and orders. The merchant controls business admission; company admins can invite members without sharing passwords. Medusa continues to run catalogue, pricing, payments, stock and order processing.

> [@mantajs/core@1.1.0-beta.9](https://www.npmjs.com/package/@mantajs/core/v/1.1.0-beta.9) targets Medusa 2.25.9.

## Start with the experience

The functional guides assume a prepared Manta application: backend, a connected Manta or Forge storefront and Admin. Learn what changes for the customer and for the merchant before exploring the implementation.

1. [Discover Core and choose a reading path](docs/index.md).
2. [Try company admission in five minutes](docs/guides/en/try-manta.md).
3. [Understand Customer, Buyer, Company and User](docs/guides/en/understand-manta.md).
4. [Choose review, immediate access or invitations only](docs/guides/en/company-access.md).
5. [Invite colleagues and remove access](docs/guides/en/invite-colleagues.md).
6. [Choose a commerce mode and place company orders](docs/guides/en/commerce-and-orders.md).

Review is the default: application and merchant approval activate the signed-in applicant directly. Invited colleagues accept separately. Immediate access is an option for a **new** company; matching a name or VAT number never automatically joins an existing company. Admins invite colleagues and manage the team. Both Admins and Members can order. They never gain merchant Admin permissions. See [company access and compatibility](docs/guides/en/company-roles.md).

## Integrate or extend

Core targets Medusa **2.25.9** for this release. See [compatibility](docs/compatibility.md) and the [installation reference](docs/installation.md) for existing applications; the latter preserves the published 1.0.5 instructions separately. The package includes modules, migrations, routes, workflows and company Admin pages. Dashboard arranges those screens; the storefront connects to the same backend contracts.

[Admission and authentication](docs/admission.md) · [API](docs/api.md) · [Data model](docs/data.md) · [Security](docs/security.md) · [Operations](docs/operations.md) · [Integration map](docs/integration-recipes.md) · [Agent instructions](docs/agents.md).

Company drafts use Medusa orders. Install `@mantajs/sales-proposals` to share an offer or receive a quote request. Company groups define commercial audiences.

## Pay a company cart with Stripe

Enable Medusa's Stripe provider in the region. As the purchasing buyer, send `{"provider_id":"pp_stripe_stripe"}` to `POST /store/b2b/carts/{cart_id}/payment-sessions` with the company header. Confirm the returned session's `data.client_secret` through Stripe.js before completing the cart. Keep card details in Stripe.js. A shared cart read does not expose the secret. To resume, repeat the preparation request as the original payer. For a delegated purchase, this is the company admin who approved the request. The requesting member cannot retrieve the admin's payment details.

## Keep purchases separate

Create a company cart with `POST /store/b2b/carts` and keep its returned ID. Each purchase can have its own native cart in the same company. Send the company header and the specific cart ID on every read, item change and checkout. Keep the catalogue cart ID separate from any purchase being reviewed. When submitting a request, detach only the matching catalogue reference. Resume a rejected request by its original cart ID, without replacing the current catalogue cart. A completed cart cannot be edited.

Company order Payments reuse the optional host `OrderPaymentsAdapter` presentation when available. With the unmodified Medusa Dashboard, Core keeps the native payment controls without an application virtual-module resolver. This changes presentation only; payment authorization, captures and permissions remain native.

## License

[MIT](LICENSE). Native-derived Admin components retain the [Medusa license and source records](upstream/README.md).
