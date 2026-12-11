# Authorization and accounting safety

Company ID in client metadata is never authority. Store routes revalidate the
active Buyer and persisted Company/cart attribution on every operation;
account currency must match. A foreign account/order ID is refused. Admin
settings and account movements use authenticated native merchant policies and
refuse delegated scoped RBAC contexts.

Only native credit_lines with reference `company_credit` belong to this
extension. Their account belongs to the attributed Company/currency. Foreign
credit lines are retained. The checkout callback validates positive finite
amounts and the amount due before reserving; it never relies on metadata to
grant access. Existing live payment sessions block selection changes.

Account row locks serialize balance writes. Journal entries, replay receipts
and checkout checkpoints commit together. Hold/debit/release and cancellation
receipts identify an exact generation. A late compensation cannot release a
newer hold or refund a cancelled order again. These mechanisms require actual
PostgreSQL/native workflow qualification; memory tests are not lock evidence.

No personal loyalty balance is selected automatically for a Company cart. Do
not add a generic native-credit-line subscriber that credits Company accounts;
returns and other modules' credits have their own destinations.
