# Adopt or rule out Manta Core

[Reference](index.md) · [Domain](overview.md) · [Choose an integration](integration-recipes.md) · [Verification](verification.md)

## The problem addressed

One person can order for themselves, their employer and another company. Linking all history solely to Customer makes a buyer’s departure or collaboration difficult. Core assigns purchasing resources to a Company while retaining the identity and provenance of each action.

Alice is a native **Customer** and an **active Buyer** of A and B. In an A tab, she creates a **native Cart assigned to A**; Karim, an A member, can take it over and finalize it. The **native Order assigned to A** retains Alice as initiator and Karim as placement actor. After Alice is revoked, her subsequent A access is refused with her existing token; her personal and B purchases remain separate. The receiving contact can be a team inbox: it replaces neither Alice nor Karim and creates no artificial Customer.

This baseline shares carts, the address book and history among all active members of the same Company. If buyers must see only their own orders, an additional policy is required across all access paths.

## Five use cases with different responsibilities

These names identify test compositions, not plugin options. The [verification status](verification.md) states what was exercised and the provider limits.

| Use case | Core provides | Application or add-on responsibility |
| --- | --- | --- |
| Public + Company (`company-shop`) | Native personal purchasing, Company registration by an authenticated Customer, colleagues and shared resources. | The same public price may still apply. Membership implies neither professional approval nor a discount; the application chooses its interface. |
| Private reseller portal (`reseller-portal`) | Company, members, commercial groups and pricing/promotion context. | Admission, reseller approval, catalog access and closing public/native paths. Also protect Store Company registration; a channel alone does not make the portal private. |
| Retail and professional (`retail-reseller`) | One person buys in both contexts without turning their personal group into Company pricing. | Context selection, channels/catalogs and commercial audiences, separate caches; verify competing native paths. |
| Supplier with quotations (`professional-supplier`) | Business accounts, native terms and assigned Draft Orders. | Bilateral negotiation with publication, revision and expiration uses Proposition Management. Company Payment Options and Bank Transfer complement terms/payments as needed; Core alone does not provide these features. |
| Mixed commerce (`complete-commerce`) | The same Company attribution and B2C/B2B boundaries within the composition. | Assemble the necessary add-ons and qualify their journeys together. This name promises neither every B2B business model nor Weight Shipping/Consignment interfaces. |

Concrete recipes and their refusals are in [use cases](use-cases.md). The [integration map](integration-recipes.md) identifies public entry points.

## Who owns what?

| Layer | Responsibility |
| --- | --- |
| Native Medusa | Customer/User, catalog, Pricing, Promotion, taxes, stock, payments, fulfillment, Order and the Draft engine. Core passes commercial context and preserves their calculations/workflows. |
| Core | Company/addresses, Buyer, commercial CompanyGroups, durable Cart/Order attribution, creator/actor, sharing, Company protections and list/export segmentation. Admin provides B2B spaces and reuses native details/actions. |
| Application policy | Private admission, professional approval, account-selection interface, catalog visibility, chosen commercial terms, providers and backend-integration authorization. Core does not decide who deserves a discount. |
| Add-ons | Bilateral quotations, Company payment terms, bank transfer, weight-based shipping or consignment according to their contracts and qualified compositions. Installing an add-on does not automatically qualify all its journeys. |
| Required extension | Invitations, distinct buyer roles, author/department restrictions, Company purchasing budgets, approvals, holding/subsidiaries or inheritance. Define permissions, data, bypass paths and recovery before announcing them. |

## Reasons to adopt or rule out Core

Adopt Core when Companies are genuine purchasing accounts, several people must share their resources and you want to retain native commerce engines. The explicit contract supports integration with an existing storefront or an authorized merchant process.

Rule out Core when the need is limited to a personal CustomerGroup discount without a shared company account. Defer adoption if your application immediately requires a parent/child hierarchy, Company purchasing budgets or buyer permissions you do not want to develop, or cannot accept the following constraints.

## Constraints to accept before integration

- **Versions**: Medusa 2.23.1/UI 4.3.1, npm installation and Medusa registration, and requalification on version changes. See [installation](installation.md).
- **Effect on native consumers**: `GET /admin/orders` and `POST /admin/orders/export` become B2C; use `/admin/b2b/orders` for B2B. Company details and actions use `/admin/b2b/orders/:id` and `/admin/b2b/draft-orders/:id`; native detail/action routes return 404 for a Company order. Personal Store lists exclude B2B.
- **Sharing**: active members access shared Company resources; the historical creator is not an exclusive owner. CompanyGroup is an audience without hierarchy or inherited permissions.
- **Integration**: the plugin does not replace the storefront. Company routes are explicit, backend helpers are privileged and Core-owned hooks must be composed without duplicate registration.
- **Operations**: Core/native tables are colocated in PostgreSQL for the qualified profile; back up and rehearse migrations, choose providers and verify recovery for their configuration. Rolling back removed contact columns does not restore their values.
- **Distribution**: local technical qualification defines neither licensing, registry nor public support. Read [distribution terms](release.md) and [qualified limits](compatibility.md).
