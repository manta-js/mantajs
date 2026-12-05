# Operations and recovery

The `b2b-recover-cart-transfers` job runs each minute and examines at most 25 interrupted transfers per pass through the same locks, lease and fencing. `needs_recovery` and `conflict_detected` require human review and are not automatically resumed. Logs expose counts, IDs and error codes, never customer snapshots. Monitor unsettled transfers and recovery failures.

Confirmation holds PostgreSQL exclusion through its effects; Redis alone cannot supply that guarantee. Losing the SQL connection does not undo a request already sent to a PSP. Deferred compensation may require human action; no compensation-retry worker exists. See [confirmation limits](reference.md#commercial-writes-and-confirmation-commit).

Before upgrade, pause writes, back up database/configuration/lockfile/archives and prove restoration. Install compatible archives together, migrate a representative isolated copy, compare records/messages/native bindings and exercise positive/negative journeys before reopening writes. Check fresh migration and upgrade separately; retain exact receipts/hashes.

Before facade removal, settle open transfers/holds, export records and disable callers. Core retains the engine/jobs/bound-draft guards; never remove those protections or delete tables to disable a facade. Missing-origin records become unavailable through APIs and can be found after compatible reinstallation. Do not release transferred carts or remove bound drafts through CRUD. Removing Core itself requires a data/guard migration plan.

No latency/volume/SLA or full multi-instance operating qualification is implied. Compare measurements on identical datasets, composition and environment.

## Cancelled requests and pending native sessions

Cancellation is a retained terminal decision, not a deletion job. Migration20261205120000 adds the enum value and refuses rollback if any cancelled record exists. Do not rewrite cancelled to withdrawn/rejected to bypass that refusal. Keep source Cart, native draft, public snapshots and audit history. Confirmed records use native Order cancellation/refund processes instead.

A published editor can be opened and cancelled without a new commercial revision. If its pending/requested native change cannot be cancelled, acceptance remains blocked. Inspect the bound native change under the normal merchant workflow; never force publication or clear commercial history. A saved private revision remains private after a later Cancel. An unavailable Payment badge means the native status read failed/is unrecognized, not that funds were received or missing; inspect the linked native Order/provider.

## RFQ Customer actor and native edit history

Customer-initiated drafts keep the Customer as the business actor in the Company
OrderContext and quotation history. Medusa's native `OrderChange.confirmed_by` is a
User reference: automated shipping/promotion edits performed during an RFQ leave
that nullable reference empty. Merchant edits continue to record the actual User.
This applies to both RFQ copies and the historical engine cart-transfer path. No
synthetic User or merchant impersonation is needed.

Upgrading prevents new invalid references; it does **not** rewrite historical
native OrderChanges. An older RFQ can still fail when the native Items editor
resolves `confirmed_by` containing its Customer ID. Preparing or saving the offer
again does not necessarily remove the earlier invalid history entry. Do not clear
quotation `confirmed_by`, Customer ownership, OrderContext or commercial history:
those fields describe a different business actor and remain valid.

For an affected existing offer, pause writes and preserve a database backup and the
exact offer/order/change IDs. Inspect only that offer's linked native OrderChanges.
A narrowly scoped correction can use the public Order module's
`updateOrderChanges({ id: affectedChangeId, confirmed_by: null })`; PostgreSQL table
writes and broad ID-prefix replacements are not required. Before an operator runs
such a correction, establish that the offer originated from a Customer, the change
belongs to its linked draft, the stored reference equals the known initiating
Customer, and no native User with that ID exists. A failed lookup caused by an
unavailable service is not evidence of a missing User. Retain before/after evidence
and verify native Items reads, lines, delivery, quotation provenance and Company
OrderContext afterward. Never replace the value with an unrelated merchant User.

The integration regression `tests/integration/rfq-native-actor.ts` exercises native
workflow creation and this single-change native module correction on synthetic
PostgreSQL data. It does not constitute an automatic production repair command or
qualify a bulk backfill. Each deployment needs a reviewed, explicitly scoped
operator procedure before reopening affected historical offers.

<a id="passer-du-moteur-séparé-au-core-103"></a>
## Upgrade from the separate engine

1. Pause the old application's writes/workers. Back up database, configuration, lockfile and installed archives; prove restoration in isolation.
2. Install Core 1.0.4 candidate and matched facades/add-ons. Replace old facade names with `@mantajs/quotation` and `@mantajs/sales-proposals`; remove the standalone `@b2b/proposition-management` plugin declaration. Core now registers those modules/hooks/jobs/guards once.
3. Retain `b2b_proposition_management` and `b2b_offer_delivery` identities, tables and migration journal. Never destructively uninstall the old module, rename records/drafts/orders or reset migration history.
4. Run `npx medusa db:migrate` and replay. Compare revisions, messages, holds, delivery requests and native links. Build Admin and execute allowed/denied journeys before reopening writes. Upgrading from integrated Core 1.0.3 also applies the additive cancellation migration without rewriting earlier decisions.
5. Verify a single engine and instance of each job/policy. Update application imports to the documented Core exports.

Rollback restores code, configuration and the validated backup together with writes stopped. A package downgrade alone does not restore changed data. Never run old/new apps concurrently against the same database during this operation. These instructions are a rehearsal contract, not evidence that the current exact candidate has passed it.

## Shipping promotion context

Shipping discount refresh uses the same server-owned Company, Company groups,
commerce type and registered promotion extensions as order promotion evaluation.
A buyer-supplied group or a personal Customer group cannot grant a Company
discount. Applications that extend promotion context should use the existing
order promotion extension contract; no facade-specific hook is required.

When qualifying a shipping promotion, compare the Cart, the linked draft, the
private revision and the published snapshot. Include an eligible Company and a
Company outside the required group. A private edit keeps the previously published
snapshot until a new publication. These are verification requirements, not a
claim that a particular deployment or provider has been tested.


## Commercial writes refused after an interrupted confirmation

A live financial lease excludes simultaneous confirmation/cancellation, but a process crash can release the lease after native conversion or payment preparation and before the commercial confirmed commit. Cancellation (including legacy Store RFQ reject), withdrawal, Admin/merchant-origin rejection, customer change requests, legacy offer edits, publication and native negotiation mutations therefore check the current native Order and financial modules under the same lease before changing commercial terms/decisions or entering native mutation. CRM notes, public messages and follow-up are not financial mutations and retain their existing separate rules.

The native Order must still be a draft. Native pending/authorized sessions, uncancelled payments, captures/refunds requiring review, an active Company Payment Options schedule/request, or any Bank Transfer submission (prepared or committed) refuse the commercial write with CONFLICT/409. Missing/unreadable native state or a configured financial module read failure also refuses. The internal diagnostic is commercial_draft_recovery_required; native HTTP conflict normalization still applies. No commercial revision, decision, associated journal or terminal status is written by a refusal, and the guard cancels/refunds/deletes no financial artifact.

An empty/unpaid native collection without financial attempts remains safe. Fully canceled attempt history without captures/refunds may retain a historical authorization amount; it is not an active payment. Canceled Company Payment Options requests/schedules do not block by themselves. A Bank proof without a submission is not an engagement. A native pending OrderChange alone is not financial commitment and does not prevent RFQ cancellation. Conversely a refund or a net-zero total alone is not proof that all sessions/authorization/commitments are cleared; ambiguous financial history requires review rather than automatic closure.

Keep the original published/private negotiation and native Order/payment IDs for recovery. Inspect the native conversion, sessions, payments/captures/refunds, optional schedules/requests and bank submission with authorized application procedures. Reconcile or compensate through their native reviewed recovery mechanisms before attempting closure again; never force proposition.status=cancelled to hide an incomplete confirmation, and never fabricate a paid/canceled payment state. A package downgrade or a blanket SQL reset does not perform that recovery. No automatic crash-recovery or PSP fencing guarantee is added here.

An already-cancelled retry remains a no-op: current Company access and revision are rechecked first, and then the original decision is returned without new native/financial checks or writes. This preserves the first cancellation even if unrelated native state later changes. The same guard also protects historical commercial transitions from the interrupted-confirmation split state; their normal eligible-draft semantics and origin-specific decisions remain unchanged. The native proxy already refuses converted Orders through requireCompanyDraft; its financial guard additionally covers the earlier interrupted attempt while the Order is still a draft.


Financial module checks use server-side unresolved-status filters (`status != canceled`) with `take:1`, rather than searching only the first page of payment history. Thus an active request after any number of cancelled attempts still prevents commercial mutation. A configured adapter returning rows despite that filter fails closed. Native payment collections, sessions, payments, captures and refunds must provide their explicitly requested array relationships; missing/null relationship data is an incomplete read, not an empty financial history. Nullable native summary amounts remain distinct from these required relationship arrays.
