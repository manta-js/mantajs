# Manta Core

[Coordinated Beta features and migration limits](docs/beta-1.md)

`@mantajs/core` makes a company a purchasing account in Medusa. People keep their own logins, can buy for several businesses and share each company's carts, addresses and orders. The merchant controls business admission; colleagues can invite each other without sharing passwords. Medusa continues to run catalogue, pricing, payments, stock and order processing.

> Suite candidate `@mantajs/core@1.1.0-alpha.3` for Medusa 2.23.1. This offline source does not announce npm publication or a general production qualification.

## Start with the experience

The functional guides assume a prepared Manta application: backend, a connected Manta or Forge storefront and Admin. Learn what changes for the customer and for the merchant before exploring the implementation.

1. [Discover Core and choose a reading path](docs/index.md).
2. [Try company admission in five minutes](docs/guides/en/try-manta.md).
3. [Understand Customer, Buyer, Company and User](docs/guides/en/understand-manta.md).
4. [Choose review, immediate access or invitations only](docs/guides/en/company-access.md).
5. [Invite colleagues and remove access](docs/guides/en/invite-colleagues.md).
6. [Choose a commerce mode and place company orders](docs/guides/en/commerce-and-orders.md).

Review is the default: application, merchant approval, then explicit invitation acceptance. Immediate access is an option for a **new** company; matching a name or VAT number never automatically joins an existing company. Core provides Admin and Member roles per Company membership. Admin manages the team and places orders; Members can prepare and place Cart or negotiated Draft orders when Approvals is absent, subject to all current Company, native payment and financial checks. An installed approval provider that refuses or fails remains blocking. Both retain Company resource access within those controls. Core defines no founder role; the optional Approvals plugin manages purchase decisions and monthly allowances.

## Integrate or extend

Core targets Medusa **2.23.1** for this candidate. See [compatibility](docs/compatibility.md) and the [installation reference](docs/installation.md) for existing applications; the latter preserves the published 1.0.5 instructions separately. The package includes modules, migrations, routes, workflows and company Admin pages. Dashboard arranges those screens; the storefront connects to the same backend contracts.

[Admission and authentication](docs/admission.md) · [API](docs/api.md) · [Data model](docs/data.md) · [Security](docs/security.md) · [Operations](docs/operations.md) · [Integration map](docs/integration-recipes.md) · [Agent instructions](docs/agents.md).

The shared [negotiation engine](docs/negotiation/index.md) lives in Core. Optional Quotation and Sales Proposals activate their respective business journeys and screens. CompanyGroups are commercial audiences; Core does not define holding/subsidiary permission inheritance or purchasing budgets.

## License

[MIT](LICENSE). Native-derived Admin components retain the [Medusa license and source records](upstream/README.md).

Company order Payments reuse the optional host `OrderPaymentsAdapter` presentation when available. With the unmodified Medusa Dashboard, Core keeps the native payment controls without an application virtual-module resolver. This changes presentation only; payment authorization, captures and permissions remain native.
