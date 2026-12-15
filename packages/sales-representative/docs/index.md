# Account Manager responsibility

[Coordinated Beta features and migration limits](beta-1.md)

Functional journeys: [English](guides/en.md) · [Français](guides/fr.md)

A Company has zero or one current representative, referencing an existing native Medusa Admin user. No separate commercial login or visibility mode is created.

- `GET /admin/b2b/sales-representative-context`: current native Admin ID, `installed:true`, `restricted:false`, `profile:null`.
- `GET /admin/b2b/sales-representatives?limit=50&offset=0&q=Alice`: native users by name, count and pagination. Maximum limit 100.
- `GET /admin/b2b/companies/:company_id/sales-representative`: current representative or null.
- `POST /admin/b2b/companies/:company_id/sales-representative`: strict `{ "user_id": "user_…" }` or `{ "user_id": null }`. Requires native Company update permission and a global merchant context. Records the acting Admin separately in the assignment audit.

Core offers explicit Company and order filters. My companies follows current assignments. My orders uses committed `order.placed` responsibility. Without a selected tracking filter, Admin visibility is unchanged.

At the native order boundary Core prepares attribution using the current Company representative. Committing after success retains that snapshot, actor, date and native amount metadata. Core commits the prepared fact from the durable native `order.placed` subscriber before forwarding its Company event; a storage failure remains retryable. Accepted-offer placement also commits after actual Draft conversion and financial receipt completion. Merely accepting an offer or preparing a Draft does not make it appear in My orders. Exact server `raw_total` takes precedence over its rounded numeric projection. Retrying the same fact is idempotent. A new draft validation may replace only an uncommitted preparation when Core proves it still owns the draft lease. Company reassignment and deletion of a native user never rewrite committed facts. No historical order attribution is inferred from today's Company assignment.

The `sales_representative` capability provides current representatives, prepared/committed facts and parameterized SQL query descriptors. It installs no middleware on native orders, users or Companies, and introduces no restricted mode. Rollback refuses to erase nonempty attribution or assignment history; export and reconcile it first.
