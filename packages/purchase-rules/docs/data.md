# Data and invariants

The module owns `purchase_minimum_version`. A row contains ID, policy_key, scope (`shop`, `company`, `cart`), scope_id, Company context when applicable, currency_code, nullable amount, version, reason, actor_id, actor_type (user or api-key), request_key, fingerprint and native timestamps/deleted_at.

The public workflow **appends** rows. Previous versions carry the audit trail; no public update/delete endpoint is provided. The latest version of `scope:scope_id:currency` is current. Scope `shop` uses `default`, corresponding to the single-store application context; multi-store policy isolation is not implemented.

A unique (policy_key, version) index arbitrates concurrent writers. A unique request_key index arbitrates retries. expected_version must match the current revision; conflict returns 409. A replay with identical normalized input returns the existing row; changed input, actor or Company context conflicts. Both inheritance removal (`null`) and explicit zero are saved as new versions with their reason.

A cart exception records the Company's identity and exact currency. It is ignored if the cart changes Company; no currency fallback is applied. An exception is scoped to the whole live cart and survives line edits within that same Company/currency. Cart expiry policies are not added in this release. Completed carts refuse new exceptions.

Cross-module resources are resolved by ID through Core; the tables do not establish foreign keys into Core's module schema. The module does not own Company/Cart/Order lifecycles. Amounts and reasons may be sensitive commercial data, and actor IDs are personal audit data. There is no automatic retention deletion: the operator must define retention and archive access. Direct generated CRUD is privileged infrastructure and must not be exposed as an unauthenticated API; use the public workflow for auditable policy changes.

The initial migration creates only this module's table/indexes. Upgrade from an existing installation adds it without changing native Cart or Company tables. Empty rollback drops it; nonempty rollback fails to preserve audit data. Fresh/upgrade/rollback tests against PostgreSQL remain required in the integrated receipt.


## Actor attribution upgrade

Migration20261124020000 adds actor_type with a non-null user default and a user/api-key constraint. Existing User rows, their IDs, timestamps, reasons and fingerprints remain unchanged; their actor type becomes explicit. New API-key rows identify the native key ID, not its created_by User. No token, hash of a token, salt, redacted key or creator metadata is copied into policy rows.

User fingerprints retain the previous canonical payload, whether actor_type is omitted or explicitly user. Only API-key fingerprints include the actor_type discriminator. This preserves historical User retries while distinguishing key and User identities even if IDs collide. A request key remains unique across actor types.

Rolling back the actor-type migration refuses while any API-key audit row exists, including soft-deleted history. Otherwise it removes only actor_type; retained User fingerprints remain valid after a subsequent upgrade. The initial migration's separate protection against deleting nonempty policy history still applies.
