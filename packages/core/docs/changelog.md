# Changelog

## 1.1.0-beta.6

Company buyers can start payment without reacquiring the cart lock on Medusa 2.25.1. For a cart already blocked by a 409 response, see [payment session recovery](operations.md#resolve-payment-session-conflicts).

## 1.1.0-beta.5

**35 Admin languages and regional variants.** Choose your language in your profile. Core, Dashboard and Sales Desk follow that choice. Storefront content stays unchanged.

**B2B navigation.** Expand **Sales** to find **Drafts**, **Carts** and, with Sales Desk installed, **Proposals**, **Quote requests** and **Assistance**. **Orders** opens the order list directly.

**New optional plugin.** Sales Desk groups merchant proposals, quote requests and requests for help with a cart. Each view follows your store settings. Core and Dashboard remain the default. To include Sales Desk, run `npx create-manta-app@1.1.0-beta.5 my-store --composition sales-desk`.

**Breaking change · Store API**

Read the customer’s memberships with `GET /store/b2b/me/companies`. For company operations, remove the company segment from Store paths and send the selected ID in `X-Manta-Company-Id`. Include the company ID in your client cache keys and refresh data when switching companies. Keep Admin resource URLs unchanged.

## 1.1.0-beta.4

New Manta and Forge projects include a short storefront guide for the generated workspace. The starter templates now exclude internal quality policies. Existing projects keep their files and configuration.

## 1.1.0-beta.3

Open a B2B price list and read **Targeting** below the dates. Leave both Companies and Company groups empty to make the price list available to all companies. Product, currency and date conditions still apply. For a promotion, check **Who can use this code?** below Campaign. Product conditions appear separately. For more than five named companies, expand the list or search by name.

Product thumbnails now work with local sample catalog paths. Newly seeded stores use relative image paths.

## 1.1.0-beta.2 — candidate

- The [generated application](beta-2.md) uses a public registry lockfile and pins the Rush Stack dependency on semver. Core behavior is unchanged.

## 1.1.0-beta.1 — private candidate

- Company Admins manage members and invitations. Invited colleagues join as Members. Both roles can place orders.
- Shared carts preserve their creator and record the buyer who places the company order.
- The CLI pairs Core with Dashboard in Manta and Forge, in B2B and mixed modes.

## 1.1.0-alpha.3 — unpublished candidate

- Draft approval advice remains readable while another operation holds the financial lease. Read advice is informational; confirmation still rechecks authorization and financial writes retain their exclusive lease.
- Company memberships provide Admin and Member roles; new memberships default to Member.
- Cart line additions can use actor-bound intents and the native durable workflow engine. See the [Cart intent contract](cart-line-item-intents.md) for its configuration and replay behavior.
- With Sales Representative installed, native Orders filters and CSV export share the selected portfolio.
- Admin extensions can reuse the [shared native table filter menu](admin-filter-menu.md), retaining their existing Medusa UI4 table state and asynchronous editors.

See the [current release manifest](release-manifest.json) for the published package and its integrity.
