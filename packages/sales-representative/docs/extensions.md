# Public extensions

`@mantajs/sales-representative/portfolio` exports pure SQL builders, normalization helpers, `PORTFOLIO_LOCK` and the `Representative`, `MembershipRelation` and `CommercialFactInput` TypeScript contracts. The service is registered as `sales_representative`. See [API](api.md) for audited methods and transaction signatures. `@mantajs/sales-representative/admin` is the Medusa Admin extension entry point; module exports support normal Medusa plugin discovery. Source internals and generated CRUD are not supported business extension APIs.

```ts
import { portfolioPredicate } from "@mantajs/sales-representative/portfolio";

const filter = portfolioPredicate("company.id", [trustedAdminUserId]);
// Apply filter.sql with filter.bindings on a trusted Company SQL query.
// This helper does not authenticate the caller or grant access.
```

Core exposes `@mantajs/core/sales-scope` and the optional portfolio adapter; it remains usable without this plugin. The Core Admin helper `@mantajs/core/admin-sales` supplies selection, filters and representative columns. Shared negotiation lists consume that helper rather than maintaining a second portfolio implementation.

For an additional Company-owned module, resolve the authenticated request scope and apply its Company restriction before count/pagination, direct-ID access, mutations and exports. Register asynchronous document authorization with Documents and preserve the original requester. Never authorize from a historical fact. A new arbitrary module is not automatically safe merely because this plugin is installed.

A native order hook prepares attribution before the native business effect; the `order.placed` subscriber commits the same fact only after successful native workflow completion. Quotation/Sales Proposals use the shared engine's transaction-aware fact adapter. A new producer must use its durable business key and the documented prepare/commit lifecycle; an event handler must not infer the original seller from the current portfolio at delayed delivery time. No periodic reporting sender is supplied.

The public Core native report reader is a read-only complement for Orders without an attribution fact. Sales registers it once during workflow discovery using the application container, passes current-company predicates and an anti-EXISTS covering both prepared and committed facts, and shares its 10000-contribution budget with the ledger. This registry does not send documents/events and does not infer a past representative. Native fallback records exist only in the report's in-memory calculation; no `sales_fact` is backfilled. They do not reconstruct pre-installation quotation/publication/follow-up/refund event histories.
