# Approvals for Manta

Optional native Medusa2.23.1 plugin adapted from the official Medusa B2B starter (`4fbf7f5c9e36ef95efa39ed2620192acd256aa6d`, MIT); see NOTICE.md and LICENSE. Requires Core ^1.2.0. Register `@mantajs/approvals` as a Medusa plugin, run its migrations, and enable native scheduled jobs. Plugin discovery loads the `approval` module and workflow registration installs its Core extension automatically.

Core owns Company Buyer roles. Admin is unlimited; Employee has a monthly Company/Buyer/currency limit. Default zero requires approval even for a free purchase. Exact amount = native final Cart total + credit_line_total, after discounts, taxes and shipping, before credit financing. Server raw monetary fields preserve up to20 fractional digits. Client totals and roles never authorize placement.

The native adapter reloads the authorized shared Company Cart, current Buyer and immutable commercial snapshot. A distinct Company Admin approves or rejects. Pending/approved requests block ordinary edits; invalidate before modifying and requesting again. Requests are one-use and exact snapshot/policy/month bound. A repeated active submission returns the same request; a rejected/invalidated request can start a new audited request.

Reservations serialize concurrent checkouts, survive payment action/unknown outcome, and retain their original month. Current policy/authority is revalidated before payment resumes; a GET never reserves/releases. Core owns payment and order effects. Do not release fundable/unknown holds. Non-Cart Employee draft/order/quote conversion fails closed until an authoritative adapter exists.

Store APIs under `/store/b2b/companies/:company_id` provide Cart status, paginated requests/detail/decision and monthly policies. Merchant `/admin/approvals` provides paginated audit/detail; native `b2b_company:read/update` permissions govern merchant reads/configuration. Merchant users cannot decide for a Company Admin. Pagination defaults20, maximum100, offset<=100000; count and filters apply before page. Amounts are strings, no opaque data wrapper.

Set `MANTA_APPROVALS_STOREFRONT_URL=https://shop.example/business-approvals` (locale prefix allowed), and configure a native Medusa email provider. Default dispatch resolves actual Company recipients and renders subject/HTML/text. The committed outbox supports exclusive claims, bounded native scheduled retry and an authorized merchant retry action. `sent` means submitted to the provider, never inbox delivery. A missing URL remains a visible configuration failure.

Applications can customize `createApprovalsExtension({resolvePlacement,isEnabled})` or register `approvalPlacementResolver`. A custom resolver must preserve authenticated Company scope and exact server amounts. Never register the same extension twice. Generated module CRUD is privileged infrastructure, not an authorized Store API.

[English functional/operations guide](docs/guide.en.md) · [Guide français](docs/guide.fr.md) · [Exact HTTP contract](docs/api.md) · [LLM index](llms.txt).

Native completion hooks alone cannot protect arbitrary PSP client-secret funding. Qualify Core's durable prepayment gateway, the exact payment provider, archive migrations, storefront paths and mutation bypasses on the integrated candidate. Memory tests do not prove database locking or email delivery. No publication or deployment is performed by this package's local qualification recipes.
