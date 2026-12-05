# Trust, authorization and refusals

This is a merchant-only plugin; company attachment is not customer membership authorization. Do not expose workflows to buyers without a separate scoped authorization layer. Every mutation verifies current link identity; frozen snapshots never authorize new operations. Strict schemas reject injected actor/company/audit timestamps and extra fields. Preserve native reservations, inventory fingerprint checks and `metadata.consignment_effects` receipts, plus unrelated native metadata.

Sorted raw Inventory item locks match native reservation/cart locks. Store operations share `consignment:store:<location>` locking. Every external writer and process must cooperate with the same shared locking provider. Native in-memory one-process locks do not protect another process. Direct native service writes, catalog mapping changes and Company/location relinking require coordination. Invalid/missing correlation and changed unmarked inventory fail closed rather than guessing history.

See [API](api.md) for entry points and [operations](operations.md) for recovery.
