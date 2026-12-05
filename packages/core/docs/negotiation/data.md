# Models, bindings and invariants

`b2b_proposition` belongs to a Company and identifies its recipient Customer. Its unique `draft_order_id` points to the native draft converted under that same ID; `order_id` is set at confirmation. `origin` is merchant/customer; `intent` is quote/assistance/prepared_order; `entry_mode` is direct/copy/transfer. These dimensions do not replace status.

Statuses are `draft`, `requested`, `published`, `changes_requested`, `confirmed`, `withdrawn`, `customer_rejected`, `merchant_rejected` and `cancelled`. `revision` versions the commercial terms; `published_snapshot` preserves the public terms. Follow-up has its separate `follow_up_version`. A native merchant User owns assignments; notes and the follow-up journal are private.

`b2b_quote_message` stores author/type, revision and text. `b2b_proposition_note` and `b2b_proposition_followup_entry` retain notes and journal. `b2b_quote_settings` controls initiation. The durable `b2b_cart_transfer` saga has one live operation per Cart, an idempotency key scoped by Company/actor/key, fencing `operation_version` and final `settled_at`. Core owns holds and transfers. `b2b_commercial_event` deduplicates facts by `dedupe_key`; a row proves no notification was sent.

<a id="phase-commerciale-distincte-de-lorder-natif"></a>
## Commercial stage and native Order

`stage` is preparation, negotiation, ordered or closed. `engaged_at` preserves the first real request/publication event. Editing an engaged record never returns it to preparation. Migration infers known historical engagement without inventing a delivery date. `customer_id` may be null for merchant preparation; customer-origin requests require an authenticated Buyer. Private preparation has inactive follow-up and no expected actor. Core adds no proprietary columns to native Order.

Store never receives private working lines, merchant notes or journal. A pending native OrderChange is distinct from `revision_in_progress`: it blocks publication and acceptance under the proposition lease, while opening/cancelling that session preserves an unchanged published revision. A committed edit creates a private revision requiring publication.

## Retained cancellation and payment projection

`Migration20261205120000` extends the status constraint with `cancelled`; it rewrites no historical rejected/withdrawn decision. Cancellation closes follow-up, preserves the draft/source cart/snapshots/history and has no edit/publish/confirm transition. Its SQL rollback refuses while cancelled rows exist rather than silently losing that decision. No HTTP deletion of a negotiation is provided.

The read-only `payment` object is null before confirmation. For a confirmed record it contains only `{order_id,status}` from the linked native Order; status is null if its current native state cannot be read or recognized. Medusa aggregates payment collections, captures, refunds and authorization using currency precision. No amount/provider payload or payment state is copied into proposition storage/history, and `confirmed` does not mean paid.

Other historical migration rollbacks may remove tables/columns. Removing a package is not a data rollback. Back up PostgreSQL and prove restoration before upgrade. Contacts, addresses, messages and snapshots contain personal data; the application owns retention/anonymization and backup protection. No automatic purge is supplied.
