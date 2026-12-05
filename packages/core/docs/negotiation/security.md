# Authorization and security

Store `/store/b2b/*` calls authenticate a native Customer and recheck current active Company membership. Admin commercial calls require a native merchant User session/bearer and applicable native policies; secret API keys are refused by the complete authorization chain. Knowing a record ID or possessing an old session grants no Company access. Store transfers also verify Cart ownership and prohibit buyer `prepared_order`; merchant transfers require justification.

Store projections exclude notes, assignee, internal due dates/journal, raw transfer snapshot and justification. Public fields/messages use explicit allowlists. The payment projection contains only linked Order ID and native status, never provider data, private collections or a fabricated paid flag. Authenticated Admin responses are `private, no-store` and must not enter shared caches.

Native conversion and pre-confirmation financial bypasses are blocked for bound drafts. Private preparation writes use the shared adoption lease; engaged writes use the Company/draft/revision-checked facade. Pending/requested native changes block acceptance under the financial lease, including the authoritative confirmation wrapper. Cancellation also holds that exclusion; once cancelled, edits/publication/conversion are refused. Keep Core's generic workflow HTTP guard installed; trusted backend code retains responsibility for its own authorization.

<a id="portée-des-permissions-admin-natives"></a>
## Native Admin permission scope

Core's global `authorizeAdmin` rejects a non-null `req.rbac_context.scope` before native authorization without removing that scope or changing the actor. Company-A-scoped RBAC grants no access to global collections or another Company's records. These APIs require the documented global permissions; delegated Company merchant roles are not supplied. Without RBAC, authenticated merchant Users remain trusted application administrators. This does not weaken Buyer isolation.

<a id="portée-des-capacités-personnalisées"></a>
## Custom capability scope

Registration enables origins application-wide, including shared HTTP APIs. Its ID identifies registration only; it partitions neither records, permissions nor workflows. Custom restrictions applied only to a plugin's own route do not protect shared Core entry points. Enforce them on every relevant entry or avoid shared activation until that integration exists. No isolated custom workflow model is supplied.

Verify cross-Company IDs, revoked Buyers with existing sessions, missing privileges, invalid/stale revisions, transferred sources, pending native edits and financial/native bypasses. Handler tests do not establish HTTP middleware execution. Keep real credentials, customer data and private proof files out of examples/logs.
