# Company roles

Core 1.1.0-alpha.3 introduces two roles on each Buyer–Company membership. They do not change the person's native Customer account or the merchant's native Admin permissions. The same person can be Admin in one company and Member in another.

| Role | Company access |
| --- | --- |
| Admin | Prepare purchases, manage the team and its roles, and place orders through the normal checkout controls. |
| Member | Prepare shared carts, read company resources and invite another Member when invitations are enabled. Place Cart or negotiated Draft orders when Approvals is absent, subject to all current Company, native and financial checks. |

Existing memberships migrate to Admin. A company registration applicant becomes Admin when their application is approved. New invitations default to Admin; the issuer can explicitly choose Member. A Member cannot issue an Admin invitation or promote themselves. The recipient still signs in and accepts the invitation before becoming a member. No email match alone grants access.

In the Admin, choose the role in the invitation form or change it in the company's Buyers table. In a connected storefront, a Company Admin changes a member's role in Team. The server verifies current membership on every operation and preserves at least one active Company Admin when changing roles. This release has no custom role editor and no department visibility restrictions.

For integrations, `GET /store/b2b/me/companies` includes `buyer_id` and `buyer_role`. The member and invitation projections include `role`. Set a role through `POST /store/b2b/companies/:company_id/buyers/:customer_id/role` with `{ "role": "admin" }` or `{ "role": "employee" }`. The visible Member label retains the technical `employee` identifier and existing hooks. The target identifier is the native Customer ID. The merchant equivalent is `POST /admin/b2b/companies/:company_id/buyers/:customer_id/role`, subject to native Company update permissions.

When Approvals is actually absent, Members can place Cart and negotiated Draft orders after all other current checks pass. An installed approval provider that refuses or fails remains blocking; absence does not bypass Company membership, ownership, stock, native payment or financial controls. The optional Approvals plugin owns spending thresholds, request/decision records and notifications; these are not Core role fields. Core's merchant review of company registration remains distinct from approval of a purchase.

This describes the unreleased 1.2 candidate. Historical npm distribution receipts do not qualify these changes. Negotiated-offer acceptance and native payment callbacks require their own connected qualification before release; a blocked Member conversion is not evidence that the full approval journey works.
