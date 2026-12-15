# Choose a shop mode and buy for a company

[Documentation](../../index.md) · [Identity](understand-manta.md) · [Admission](company-access.md)

Manta separates **what kind of shopping the application offers** from **which company this person may represent**. Catalogue visibility, account selection and server authorization must agree.

## Choose the commerce mode

| Application experience | Anonymous visitor | Signed-in customer |
| --- | --- | --- |
| B2C | Browses public catalogue and uses native personal checkout, including guest checkout where configured. | Shops personally and sees personal orders. No company navigation. |
| B2C + B2B (mixed) | Browses public products/prices and can order as guest. Professional registration follows admission policy. | Chooses personal context or any active company membership. A pending request does not unlock company access. |
| B2B only | Arrives at login/professional access, not an anonymous shopping catalogue. | Chooses among active company memberships. Without one, follows admission/invitation or sees waiting/access state. |

Declare Core's required `options.commerce.mode` as `mixed` or `b2b_only` in `medusa-config.ts`, then restart/rebuild the affected backend and storefront. Admin has no editable Commerce setting. Database values and environment flags do not override this code configuration. The compatibility GET reports the effective mode; the old POST returns HTTP 409 with `configuration_managed_in_code`. A native B2C storefront has no `manta` key in `next.config.ts`; company storefronts use `manta.commerce.mode` with the same `mixed` or `b2b_only` convention. The backend and storefront compositions must agree.

In B2B-only mode, Core enforces a server-side policy on native public shopping paths, beyond hiding storefront links. Authentication, admission and invitation entry points remain available so new people can join. Company routes still require active membership and an active company. Do not interpret B2B-only as removing every `/store` endpoint: onboarding and identity recovery need their own routes. See [native route policy](../../native-api.md) and [security](../../security.md).

Changing commerce mode does not delete personal history, companies or memberships. Admission is separate: B2B-only portals can choose review, immediate or invitation-only registration.

![The shopping context and company admission policy are separate decisions.](../../images/commerce-en.svg)

## Select who you are buying for

Camille can open **Personal account**, **Atelier Rivage** or **Maison Serein** in a mixed shop. In B2B-only, the selector offers authorized companies. Those choices use one login but different purchasing contexts. Opening another company's URL does not grant membership.

Company pricing uses the current Company and CompanyGroups with native commercial rules. Joining a Company does not automatically create a wholesale discount. Configure price lists, promotions and distribution channels in Admin. A personal CustomerGroup must not grant business pricing merely because the same person is logged in.

CompanyGroups define commercial audiences, not holding/subsidiary relationships. Two companies in one group do not share orders or members.

![A real mixed storefront: Camille can switch between two authorized companies and her personal account. Prices shown are synthetic configured prices, not an automatic membership discount.](../../images/05-company-catalog.png)

## Place and follow a company order

With catalogue, region/currency, stock, shipping and a payment provider prepared:

1. Open the intended workspace and check the company name.
2. Select product/variant and quantity, then open the company cart. Active colleagues share company carts; the creator is historical provenance, not exclusive owner.
3. Choose company billing/shipping details. Supply transaction contact email and shipping phone. The Company has no general email/phone fields.
4. Select supported shipping/payment options and complete checkout. Native Medusa calculates totals, taxes, promotions and payment state.
5. Find the result in that workspace's **Orders** and Admin **B2B orders**. Personal orders stay in their personal list.

The result is a native Medusa Order with company attribution. It preserves cart creator and placement actor when a colleague or merchant finishes the purchase. Addresses and snapshots on the transaction retain historical values when the address book changes.

The merchant can also prepare a company Draft Order and place an order on its behalf through authorized Admin flows. Payments, fulfillment, returns and refunds depend on native engines/providers; a manual test provider does not qualify every real payment service.

## Scope before extending

Core supplies company accounts, admission/invitations, shared resources, attribution, commercial targeting context and the shared negotiation backend. Quotation and Sales Proposals activate their respective quotation journeys and UI; Core alone does not add their screens. Documents, credit, special payment terms and other extensions have their own contracts.

Core 1.1.0-alpha.3 provides [Admin and Member roles](company-roles.md). Custom roles, department-only visibility, budgets, manager purchase approval and holding permission inheritance need an additional policy/extension. Merchant admission review is not purchase approval.

For filtering, attribution and interrupted checkout recovery, see [segmentation](../../segmentation.md), [native API](../../native-api.md) and [operations](../../operations.md). After a lost checkout response, inspect existing order/state before trying to pay again.

## Manage the company day to day in Admin

- **Companies:** create the purchasing account, edit its legal/billing details, and suspend or reactivate it. Suspension blocks company Store access for every Buyer; it preserves company history. Do not treat suspension as deletion.
- **Buyers:** grant an existing Customer membership or remove that membership. Removing a Buyer does not delete the person's Customer account. A guest contact still needs the native login/invitation journey to use the storefront.
- **Addresses:** edit the single billing address; it cannot be deleted. Add/edit shipping addresses, choose a default and soft-delete shipping addresses when no longer used. Existing transaction snapshots stay unchanged.
- **CompanyGroups:** create commercial audiences and manage company membership for pricing/promotions. Group membership grants no access to another company's resources.
- **Lists and exports:** use filters and pagination. A route's maximum page size is not a maximum total number of companies or orders. The API returns counts with offset/limit; preserve the active filters when changing pages or exporting.

The [API reference](../../api.md) gives exact per-resource page sizes and operations. Company order actions reuse native Medusa payment/fulfillment/refund behavior through the authorized company routes.
