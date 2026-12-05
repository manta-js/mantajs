# Operations

## Dependencies and startup

PostgreSQL and Manta Core are required, alongside the standard native User and API Key modules for Admin identity checks. Payment, notification, PDF and search providers are not added by this module. Its loader resolves the module and Core extension registry; startup failure is preferable to missing enforcement. Configure the plugin once and do not double-register its extension.

## Errors and recovery

`purchase_minimum_not_met` is an expected checkout refusal, not an infrastructure error. Surface missing_amount/currency from the evaluation endpoint. INVALID_DATA on native totals warrants investigation of cart calculations/provider version. CONFLICT during save means expected_version or request-key reuse mismatch: reload the current policy, retain the original request key only for an identical replay. Unexpected database/read errors propagate; never turn them into allowedtrue.

A policy change is an audited append. No email or external side effect follows. If a workflow fails after the append, repeat its request key/input; the append is not compensated away. Partial storage state is a single row, arbitrated by unique constraints. The native Cart transaction does not make a global transaction with policy writes; policies apply as read during checkout validation.

## Migration and retention

Back up the purchase_minimum_version table with native Company/Cart backups for consistent context. Fresh install and upgrade add only module tables/indexes; rollback preserves nonempty history by refusing. Verify archive restoration before an operator-approved cleanup. There are no module timers, expiring waivers, automatic retention jobs or reindex tasks.

The current UI loads latest20 records; server history pagination caps100. Evaluating a cart resolves Core context, cart totals and three indexed latest-policy lookups. No performance budget is claimed until the integrated receipt measures it on representative data. Large histories require observing index size/latency rather than a promise of unlimited volume. Repeat representative reads/checkouts before raising production load.


## API-key lifecycle

Create and revoke keys through native Medusa API Key management. The plugin requires secret keys for Admin integration and records their native IDs. On the current Medusa 2.23.0 host, native key management accepts revoke_in. Purchase Rules treats revoked_at at or before the action’s validation time as expired/revoked; a future timestamp has not yet revoked the key. Native secret-key Basic authentication and refusal/replay after revocation are part of the current HTTP campaign. There is no separate custom expiration field. Rotating a key changes the actor ID: read prior history with the new authorized key rather than replaying an old request key under a different identity.

Audit remains readable independently of a key's later revocation, subject to the reader's current authorization. Upgrade adds actor_type with a User default without rewriting legacy fingerprint data. Back up and restore this column with policy history; dropping it while key rows exist is deliberately refused. Never rewrite historical API-key actors as creator Users to make a rollback succeed.

## Shared migration ledger

Medusa shares migration names across modules. The historical `Migration20261124010000` identifier is retained; `Migration20261124010001PurchaseRules` replays this module’s additive initialization under a distinct name before later upgrades. It is safe when the other module ran first or when tables already exist. Its rollback is intentionally a no-op; the original guarded rollback remains responsible for removal. Back up the shared database before migration.
