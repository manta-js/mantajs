# Migrations, operations and performance

For company-scoped Store requests, send the selected company ID in `X-Manta-Company-Id`.

[Reference](index.md) · [Installation](installation.md) · [Security](security.md)

## Migrate a fresh or existing database

A fresh installation applies module and link migrations through `npx medusa db:migrate` in the application. On an existing database, first identify source/target versions, tables, constraints and consuming plugins. Stop writes during the chosen window, back up, restore in isolation and rehearse the same upgrade. A build is not migration evidence.

| Migration | Effect to account for |
| --- | --- |
| `Migration20261027224428` | Initial domain tables and attribution constraints. |
| `Migration20261030122036` | Domain/Admin changes and singleton billing protection. |
| `Migration20261103121000` | Groups/memberships, metadata, origins, placement actor and snapshot_version; OrderContext.customer_id becomes nullable. Old contexts = legacy. Company FKs NOT VALID preserve historical anomalies. |
| `Migration20261103180000` | Address metadata, is_default_shipping boolean and partial unique default-shipping index. |
| `Migration20261104103000` | **Removes Company.email and Company.phone.** Rollback recreates empty columns without restoring values. |
| `Migration20261116120000` | `b2b_cart_hold` table and live hold uniqueness per cart; additive, earlier carts remain open. |
| `Migration20261118120000` | `b2b_commerce_setting` table for commerce mode. Rollback removes the setting. |
| `Migration20261118130000` | `b2b_order_placement` table for Company placements. Rollback removes placements. |
| `Migration20261118160000` | `order_id` column and partial unique index: linked placement remains its order’s durable Company origin. Rollback removes this link; already attributed orders remain classified by their attribution. |
| `Migration20261124120000` | Adds the `b2b_cart_draft_preparation` journal and indexes. Rollback deletes the journal but undoes neither the created native draft nor the transferred hold: reconcile before rollback. |
| `Migration20261202230000` | Removes only the informative assignment table `b2b_sales_representative`, without `CASCADE`. Rollback recreates its empty schema; it does not recover assignments. |
| `Migration20261203120000` | Adds `b2b_campaign_context` and its active-campaign unique index. Rollback removes the recorded campaign contexts, not native Campaigns or Promotions. |
| `Migration20261209090000` | Adds admission requests, Company invitations and singleton admission settings. Down migration refuses to erase admission/invitation rows; export and explicitly migrate them first. |
| `Migration20261209160000` | Adds registration/issuance policies, invitation `token_issued_at` and Buyer `revoked_at`. Previously inactive Buyers receive the migration time as their revocation cutoff; older tokens no longer authorize them. Down migration refuses retained cutoffs or nondefault policy settings until explicitly reconciled. |
| `Migration20261211050000` | Adds typed initial/latest invitation attribution, revocation actor/time and the chosen lifetime. Legacy latest/revocation actors remain unknown; a valid rounded issued-to-expiry lifetime (1–168 h) is retained, otherwise 72 h. Rollback refuses retained attribution until exported and reconciled. |

Existing active Buyer rights are preserved. Inventory pending links for previously inactive Buyers before upgrading: a merchant must rotate or issue a link after migration to explicitly reauthorize them. Historical `updated_at` is not a revocation timestamp. Verify pending/no access, self-submitted applicant approval/recorded Customer membership, explicit acceptance and revocation on the migrated copy. Changing registration mode affects new intake; it does not approve old pending requests automatically.

Before invitation issuance or retry, configure `MANTA_INVITATION_ACCEPT_URL` on the backend to the connected storefront `/business-invitation` page. ENV takes priority over the legacy DB URL; the Admin shows it read-only. The CLI derives the local URL when generating a storefront and omits it with `--no-storefront`. Email delivery defaults to disabled; merchants and active Buyers can deliberately copy/share a configured link. Core renders the React Email `manta-company-invitation` subject/HTML. To enable email on Medusa Cloud, leave the email channel free for automatic Medusa Emails and verify a sender domain for external recipients. Outside Cloud, explicitly register a native provider, such as optional `@mantajs/core/notification-resend`; Core itself never registers a provider. Approval uses the recorded authenticated self-applicant and their submitted consent. Default Admin additions always issue an invitation, including for registered Customers; selecting a Customer only selects its email. Claim creates a distinct native Customer for a new identity and never merges a historical Guest by email; the person saves their own profile. A failed invitation delivery retains the Company and invitation; inspect delivery state, then retry to rotate the token and invalidate the old link. Issuance pause blocks new links and rotation while existing links retain their expiry/revocation rules. See [admission operations and notification contracts](admission.md).

Customer contact details, CompanyAddress phones and existing snapshots are not removed by `Migration20261104103000`. If old general contact details are needed, export them before migration and explicitly decide their destination; do not inject them arbitrarily into an order contact.

The application migration script `create-b2b-policies` complements these data migrations when RBAC is available. It creates B2B CRUD policies without roles or grants; it has no effect without the RBAC module. If that module is added later, follow the explicit command in [installation](installation.md).

PostgreSQL backup example: supply only the URL of the database authorized for backup and keep the file and credentials out of logs/repositories. This command neither restores nor changes data.

```sh
umask 077
pg_dump --format=custom --file=medusa-before-core.dump "$MEDUSA_DATABASE_URL"
```

Rehearse restoration into **another authorized empty database** using `pg_restore --dbname="$RESTORE_DATABASE_URL" medusa-before-core.dump`, then migrate that copy with test configuration. Verify counts, IDs, historical contacts, attribution, personal orders and out-of-scope plugins before/after. A backup without a rehearsed restore does not prove recovery.

Before contact removal, a targeted SQL export can use `SELECT id,email,phone FROM b2b_company` in that source version, followed by a private CSV export. After removal these columns no longer exist: their rollback does not recover data. The owner defines export retention, encryption and deletion.

Rollback of `Migration20261103121000` refuses to restore customer_id NOT NULL while merchant Orders without Customer exist; do not invent a Customer to make it pass. It removes groups/provenance/actors and may lose their data. Address-field rollback also removes metadata and defaults. To return to a backed-up state, restore a complete copy and check writes made since; blind restoration may lose those writes.

Inspect old NOT VALID FKs, explicitly repair anomalies and validate the appropriate constraints. Lack of validation does not authorize deleting historical rows. Domain data and search may need reindexing after migration.

## Remove old merchant assignments (1.0.2)

`Migration20261202230000` removes only `b2b_sales_representative`. Historical migrations remain unchanged. These assignments were informative: their removal creates or removes no purchasing rights or User permissions. Company, Buyer, addresses, Cart/Order attribution and native User/Customer identities remain in place. Old links were read-only: no additional native join table needs removal.

Before upgrading, create and restore the full backup described above in isolation. If the information must be retained separately, also export `b2b_sales_representative` rows to a private location. Then apply the upgrade to the isolated restored copy and compare Company/Buyer/User/Customer IDs, fields and counts, and attribution before/after. Verify that old assignment routes return 404 and the Company page retains its buyers, addresses and orders.

Removal uses PostgreSQL RESTRICT behavior: an unknown external dependency fails the migration instead of being cascaded away. Identify and explicitly migrate that consumer before retrying. Rollback recreates an empty table with its indexes and Company FK; deleted assignments do not reappear. Recover them through the verified backup, reconciling intervening writes.

## Company search

`b2b_company` is a private Admin Search index. It projects names, billing location and active-member contacts. Normalized fields, contacts and internal reverse IDs are not retrievable. Do not add it to Store-accessible entities.

Global search retains the native Medusa entities. Manta Dashboard uses the B2B segment in its business space; the native Admin retains B2C global search. Search for companies from the Companies list. Orders, customers, price lists and promotions are filtered by segment before totals and pagination. See [Admin segmentation](segmentation.md#global-search).

Default search favors exact all-term results, then fuzzy text-name matching when no precise result exists; email and purely numeric searches must not become approximate identities. Accent/case normalization does not change business data. CompanyGroups use their CRUD name search.

Company/address/Buyer/Customer events update the index. Medusa 2.25.1 supplies PostgreSQL Search in its default configuration. If Search is disabled, the Companies directory fails with 400 `Search module is not loaded.`; it has no unindexed fallback. For a custom deployment, configure its worker/event processing and Search provider, then use the application’s native index-management tools for migration/initialization. For explicit reindexing, create `scripts/reindex-b2b.ts` in **the consuming application**:

```ts
import { Modules } from "@medusajs/framework/utils";
import type { ExecArgs } from "@medusajs/framework/types";
export default async function ({ container }: ExecArgs) {
  await container.resolve(Modules.SEARCH).reindex({ index: "b2b_company" });
}
```

Then run `npx medusa exec ./scripts/reindex-b2b.ts`. The application needs a suitable provider and index schema. The index may be eventually consistent; purchasing rights and attribution are still read from the domain. Cloud Search or another provider requires its own test recipe.

## Providers and events

| Service | Application responsibility |
| --- | --- |
| PostgreSQL | Domain/constraint persistence; backup, restore and volume. |
| Workflow and locking | Persisted executions, recovery and consistent shared locks across instances. |
| Event bus / workers | Event delivery and processing, retries and catch-up. |
| Search | Private index, migrations/reindexing, event consumption. |
| Cache | Context-sensitive keys and invalidation; preserve private responses. |
| Payment / Fulfillment / Tax | Configured native providers, test credentials then specific qualification. |
| Notification / File | Asynchronous exports, accessible private storage, notifications/recipients. |

A nondurable local provider does not qualify a multi-instance deployment. The `order.placed` relay to `b2b.order.placed` uses a stable order event_id; delivery may repeat. A subscriber keeps a durable effect record for that event_id. Also deduplicate at the external provider with a stable key and the same parameters after a lost response. A nondurable bus may lose the event on a crash: document catch-up/reconciliation and use the actual announced production profile.

Do not add a second hook to Core-owned hooks. Company workflows and private adapters require requalification on every version upgrade, including promotions, quantity pricing and shipping. Native payment/return/refund operations remain real effects in an application connected to real providers.

## Resolve payment session conflicts

When a buyer starts a payment session, Core locks the cart through price refresh,
payment collection creation, provider session creation and activity recording.
Medusa runs session creation as a child of that step and shares the cart lock.
The separate order completion workflow then takes its own locks.

If payment preparation returns 409, reload the cart and check its current total,
payment sessions and any existing order before retrying. Keep Redis enabled.
Never delete a cart lock or create a second provider payment to bypass a conflict.

### A cart blocked by the beta 5 lock conflict

This procedure is restricted to Core 1.1.0-beta.5 on Medusa 2.25.1. Verify the
server logged a failed acquisition of this same cart key during payment session
creation. A 409 alone is insufficient. Stop writers and workers, back up the
database and confirm with the provider that no payment operation started.
Install the fixed Core before reopening checkout.

If rollback removed the payment collection but left the original preparation,
an operator can retire that single preparation using the following guarded
statement in psql. Bind the verified `cart_id`, `company_id` and `attempt_id`
with `-v`. Use a transaction and verify the returned ID before committing.
If no row is returned, roll back and investigate. Do not relax the conditions.
The statement preserves the original attempt for audit. After recovery,
ask the original buyer to reload the cart and review the total again.

```sql
-- Operator-only, one known failed cart, with writes stopped and a verified backup.
-- Use only for the 1.1.0-beta.5 nested cart lock failure on Medusa 2.25.1.
-- Refuse anything with a provider claim, session, receipt, order or active collection.
UPDATE b2b_checkout_attempt AS a
SET state = 'canceled', updated_at = now(),
    error = 'Retired unclaimed beta 5 preparation after cart lock conflict'
WHERE a.cart_id = :'cart_id' AND a.company_id = :'company_id'
  AND a.id = :'attempt_id'
  AND a.deleted_at IS NULL
  AND (a.state = 'prepared' OR (a.state = 'reconciliation_required'
    AND a.error = 'Payment candidate or membership changed; reconcile the original authorization'))
  AND a.provider_attempted_at IS NULL AND a.payment_session_id IS NULL
  AND a.order_id IS NULL AND a.receipts::jsonb = '{}'::jsonb
  AND a.provider_id IS NOT NULL AND a.payment_collection_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM cart c WHERE c.id = a.cart_id
    AND c.completed_at IS NULL AND c.deleted_at IS NULL
    AND c.metadata->>'b2b_placement' = a.placement_id)
  AND NOT EXISTS (SELECT 1 FROM order_cart oc WHERE oc.cart_id = a.cart_id)
  AND NOT EXISTS (SELECT 1 FROM cart_payment_collection cpc
    WHERE cpc.cart_id = a.cart_id AND cpc.deleted_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM payment_session ps WHERE ps.payment_collection_id = a.payment_collection_id)
  AND NOT EXISTS (SELECT 1 FROM payment p WHERE p.payment_collection_id = a.payment_collection_id)
RETURNING a.id;
```

## Recover a workflow after process termination

Company checkout holds two owner-scoped locks without expiry: `b2b-checkout:<cart_id>`
and the native `<cart_id>`. They use the provider's public acquire/release protocol
(`ttl: 0` / `expire: 0`), including same-owner reacquisition after a persisted
checkpoint. A live invocation cannot lose these locks merely because a callback
takes longer than 120 seconds. Normal completion and workflow compensation release
them with their original persisted owner. Providers must preserve non-expiring
ownership across processes; the in-memory provider is for one-process development.

For cross-process Redis or Postgres locking, configure a durable workflow engine
before using this checkout protocol. `store: true` on the default in-memory engine
cannot retain the owner after a process dies. Obtain the owner from the retained
output of step `b2b-checkout-lock-owner` for the checkout execution; preserve that
execution and its correlation ID during recovery. If that execution was lost,
stop writers and follow provider-specific, audited reconciliation rather than
inventing an owner or assuming a new transaction can take over.

A failed compensation can leave either or both keys locked, even when the business
operation has failed. Alert on long-held `b2b-checkout:*` ownership and correlate it
with the native cart key and the retained workflow state. A long duration alone
never authorizes release while the original worker may still be writing.

This non-expiring guarantee applies to Company checkout. Cart-to-Draft preparation
uses its separately documented finite acquisition lease and hold protocol; it
must not be treated as the same persistent-lock recovery mechanism.

The workflow checkpoints the owner before the first lock acquisition. After
an interruption, look up the retained execution by its transaction ID. Match
the owner to the selected cart, then verify the original buyer, payment session
and amount against the checkout attempt. If an order exists, verify its cart
link and company attribution. Escalate any missing or inconsistent evidence.
Do not start a second payment or assume restarting the process cleared a lock.

A killed worker leaves persistent locks. Confirm that every worker executing that
attempt has stopped before resuming the **same persisted transaction and owner**.
If replay is unsuitable, first reconcile Cart, Order, payment, attribution and
reservations using a backed-up isolated copy; an authorized recovery can then use
the Locking Module's owner-scoped `release` for those two keys. Do not use wildcard
release, start a different owner while the previous worker is alive, or rely on a
timeout to recover ownership. Redis restart without persistence, eviction, manual
deletion and provider failover that loses lock state require stopping writers and
reconciliation; they are not covered by this exclusion guarantee.

Before upgrading an installation with an interrupted checkout from an earlier
finite-lease version, reconcile that execution under its original version. Do not
mix a checkpoint containing an old expiring lock with the new lock protocol.

`store: true` requests execution retention from the configured workflow provider; with the default in-memory provider, this is not durable persistence after process termination. It does not guarantee a dead process resumes automatically. Distinguish the persisted workflow transaction, business outcome and received HTTP response. After a lost response, read Cart/Order, attribution and payment before replaying creation; HTTP 200 without a result does not prove finalization.

If the process dies during a step, the transaction may remain `invoking` with a `waiting_response` step. Simply rerunning `.run({ input, context: { transactionId } })` on the same transaction does not necessarily restart that step. An authorized backend operator inspects the retained execution, identifies the interrupted step’s exact idempotency key and uses the workflow’s public `retryStep`; see [the extension example](extensions.md). Do not invent a key from cart ID alone or expose this recovery command to the Store.

Before recovery, confirm the old process has stopped working and check persisted effects and provider lock state. Reuse the same transaction and data; follow the recovery worker to its final state, then verify uniqueness of the Order, context, initial actor, reservations and payment effects. A retry request does not prove execution. On failure, inspect compensations and reconcile native effects before another attempt.

HTTP checkout retry after a lost response and step recovery after process death are distinct scenarios. PSP and subscriber idempotency keys remain necessary. No universal automatic recovery or exactly-once delivery is promised; test the actual workflow/locking/event-bus profile and interruption point. Redis evidence in the [baseline](verification.md) concerns only the subscriber after checkout commit. The Medusa 2.23.0 campaign also interrupted the backend and Redis before Order creation, then replayed HTTP checkout after restart: exactly one order persisted, including after a second replay. This recipe uses the default in-memory workflow engine and creates a new SDK parent per HTTP request. It qualifies neither recovery of the same `transactionId` nor checkpoints in a persistent Redis/PostgreSQL workflow engine; these configurations require a dedicated recipe before adoption.

After checkout compensation, also check `Payment.canceled_at`: a native session can still show `authorized` while its payment was canceled. Core then refuses another checkout of the uncompleted cart with `400 invalid_data`. Renew sessions through `POST /store/b2b/carts/:cart_id/payment-sessions` with the appropriate provider, then complete again. Verify the new payment is authorized and not canceled; HTTP 200 or session status alone is insufficient.

Core retains checkpoints at placement and reservation boundaries. In this edition targeting Medusa 2.25.1, its local `persisted-native-step` adapter also serializes synchronous subworkflow compensation state into the parent checkpoint, then restores their transactions to invoke native compensation. Native children without `store: true` have no durable state of their own loaded by the SDK. This retention does not prove automatic recovery after abrupt process termination; compensation and replay tests qualify only the interruption points actually exercised. The adapter neither replaces native operations nor globally configures their retention. It depends on the qualified SDK and requires requalification on native changes. These states include native data needed for compensation: size grows with the cart and hooks. Monitor checkpoint size and retained executions; do not purge an execution that may still need compensation.

Before updating Core, the SDK or hooks, stop new writes, finish or reconcile in-progress executions, back up and deploy. Resuming a transaction with a different definition or handlers is not qualified. A new fix does not repair recovery data already lost by an old execution. Termination during compensation, asynchronous subworkflows added by extensions and interruptions inside an ORM transaction or PSP require their own tests.

## Performance and volume limits

B2C/B2B Order lists and the Company Admin Draft list now filter attribution in PostgreSQL through `EXISTS`/`NOT EXISTS` before native count and pagination. Company counters are aggregated in the database; displaying a count does not transfer every order’s details. These selections require Order and Core tables in the same PostgreSQL database. Modules externalized into separate databases need a dedicated adapter and are outside this profile.

CSV exports retain a serializable scope description and reconstruct the predicate on every page with a stable ID cursor. They use native Order, File and Notification projections, protect CSV cells and remove incomplete files on failure. Their internal workflows are `b2b-export-scoped-orders` and `b2b-export-scoped-customers`; recovery persists no ephemeral SQL-fragment identifier.

Customer CSV uses the fixed columns `id`, `email`, `first_name`, `last_name`, `company_name`, `phone`, `has_account`, `created_by`, `created_at`, `updated_at`, `metadata`, `addresses`, `groups`, `orders`, `additional_fields`. Objects and arrays occupy a single JSON-encoded cell, including empty arrays; absent/null fields produce empty cells. Selected custom fields and hook contributions outside the standard columns are retained by their original name inside the `additional_fields` JSON object. Hook overrides of standard fields remain in the corresponding standard column. This replaces data-dependent flattened columns such as `metadata.some_key` or `addresses.0.city`: consumers of that layout must parse the JSON cells instead. Column meanings and order are identical across pages and batch sizes. CSV injection protection remains enabled. JSON exports retain their existing record format.

Customer export page sizes are capped at 100. File generation reads and uploads one page at a time with provider backpressure; it does not collect every customer record to discover columns. This does not bound the pre-collected customer ID list, hook input, or the number of related records on an individual customer; size those separately in volume qualification.

`companyOrderIds` remains available to integrators explicitly requesting every ID; memory use grows with history. Order lists, Company Draft lists and their paginated exports must not use that collection. Cart lists also use an SQL attribution predicate. Selecting Companies in a group applies membership in the database before count/pagination without materializing every Company in the group.

Historical internal measurements predate SQL-predicate corrections to Draft and Company-group lists. They do not qualify the corrected paths or 1.0.3 archives.

`getCompanyGroupIds` collects current audiences for one Company: cost depends on their number, not total Order history. Do not truncate memberships to hide cost, as that changes pricing and promotions. Company indexing may still load all contacts in a Company batch; filter options may scan distinct values across the entire scope. Core publishes no universal volume ceiling or SLA.

Before adoption, define representative volumes and a measurable budget: Companies, Buyers/Company, groups, active carts and historical Orders; initial and deep pages; concurrent users. Measure on the same database and provider: p50/p95/p99 latency, errors, query count/duration, memory and event-bus work. Separate cold/warm caches and instrumentation. Measure catalog, directory, B2C/B2B lists, pricing, checkout and export; record growth at 1k/10k/100k contexts where relevant to the target.

Compare baseline and candidate with the same protocol. An isolated benchmark proves neither improvement nor a threshold. Do not truncate IDs to a first page to hide cost: a selection/index adapter must preserve attribution, permissions and count. Application-specific budgets are approved for the target application and replayed against its exact artifact.

### Historical internal Medusa 2.23.0 measurements

These measurements are not qualification of 1.0.3. Re-run the applicable workloads against your exact candidate and deployment.

The historical internal runtime was measured on Node 24.14.1/PostgreSQL 16, with a benchmark worker limited to 1536 MiB and 100% CPU. Every warm HTTP measurement includes 5 warmups and 40 samples; PostgreSQL/OS caches were not purged. These figures are local observations, not an SLA or Cloud qualification.

| Surface and synthetic dataset | Observed result |
| --- | --- |
| Global Orders: 100000 complete native Orders and 100000 Companies | p95 419.79 ms; 14 SQL queries, including one batched attribution query above native. No HTTP failures. |
| Compared Order hydration: same 20 IDs and 11 native fields | Three Core measurements 14/14/14 and native 13/13/13; identical native projection after removing only added Company fields. |
| Directory: 100000 Companies, real PostgreSQL Search index and 10000 complete Orders | p95 285.82 ms; 4 SQL queries. The 20-entry page includes 9981 Orders for one Company and 1 Order for each of the other 19. |
| Carts: 100/10000/100000 attributed carts | 12 SQL queries independent of page sizes 1/20/100; p95 below 500 ms. Historical internal measurement; no current archive or UI qualification. |

A fixed ceiling of 10 SQL queries was not met on the historical Order dataset. The historical Medusa 2.23.0 comparison used a versioned budget: global Core overhead <=2 above measured native hydration, without reducing native fields or objects. The measured path adds 1 query; fallback for a snapshot without a name may add a second and is not claimed exercised in this campaign. A Company-scoped route adds its existence check, counted separately (15 SQL observed for one Order).

The native comparator filters the returned 20 IDs and its count is 20; its latency is therefore not a baseline equivalent to global selection/count over 100000 Orders. It proves projection equality and SQL overhead, not latency improvement. The dense-directory profile is separate from the Order campaign: it does not qualify 100000 concurrent Orders with that index. An earlier combined dataset could not run because disk admission failed; it produced no HTTP measurements. Replay with your application’s densities, filters, deep pages, concurrency and providers.

## Diagnostics and monitoring

| Symptom | Check |
| --- | --- |
| Company absent from the directory | Index/schema, worker, events, reindexing and filters; do not grant rights from Search results. |
| Store 401/403 | Customer token, current membership, Company status, resource and key/channel. |
| Inconsistent B2B prices | Currency/region/channel, current groups, commercial rule, calculation Customer, Company orchestrations and hook collisions. |
| Contact required | Explicit cart/Draft email and shipping phone, not Company.email or an email inferred from session. |
| Draft cannot convert | Active Company, currency, contact, native state, stock and in-progress edit. |
| Export without download | Workflow worker, File/Notification, permissions and provider public/private URL. |
| Duplicate subscriber effect | event_id/external key, durable deduplication storage, retries and lost response. |
| Inconsistent Dashboard | Reproduce with role/filter/date/locale/empty state and the effect of native B2C lists/exports. A correct list does not prove dashboard aggregates. |

Monitor expected/unexpected errors, workflow and lock duration, event backlog/retries, Search freshness, DB resources, creation/reservation/payment and export failures. Retain correlation ID, Order/Company ID and event_id without publishing tokens or contacts. Exercise process termination during writes and recovery with the chosen providers. Replay time-sensitive checks and backup/restore before release.

## CartDraftPreparation: diagnose a partial operation

A completed Cart-to-Draft preparation also remains replayable after its draft is shared and the Buyer confirms a commercial proposition. Core verifies the unchanged original customer/placement plus the exact committed proposition, revision, confirmation actor and history. During the gap before that commercial commit, replay returns an HTTP 409 conflict without changing the ready journal or its committed hold. The service error is `cart_draft_confirmation_in_progress`; Medusa may serialize conflicts with its generic `invalid_state` code. Read the preparation status to distinguish a ready journal awaiting commercial completion from `needs_recovery`. Retry or reconcile the commercial confirmation before replay; a converted Order alone is never sufficient proof.


Inspect the journal and reserved native Order by ID through privileged, audited backend access. Native writes and the journal are not one atomic transaction.

| Observed state | Behavior and action |
| --- | --- |
| Lost response after `ready`, intact invariants | Exact replay retrieves the same `draft_order_id`, without a second creation. |
| Existing native Order and non-`ready` journal | HTTP 409 refusal with preparation state `needs_recovery`. The same merchant and key do not automatically finalize the operation. |
| `ready` journal, missing v1 receipt, inconsistent attribution/placement or transfer hold | Refuses to return success; reconcile writes, never trust the `ready` label alone. |
| Soft-deleted reserved Draft | It is not silently recreated. |
| Uncertain native creation in transfer mode | Preserve the hold and journal; do not reopen the cart and risk a second purchase. |

Result integrity requires a v1 server completion receipt, Company attribution, the original merchant (`placed_by_actor_type=user` and the request actor ID), `admin` origin and original customer ID on both attribution and placement, and, for transfer, a consistent terminal hold. The original customer (including an email-only null customer) comes from the persisted preparation snapshot, not the current cart binding or Buyer membership. Later native customer/contact edits, Draft conversion and promotion changes do not replace this initial provenance or invalidate a completed preparation. The receipt is written atomically with `ready` after native workflow success, initial promotion processing and transfer commit. A promotion legitimately changed or deleted after creation does not invalidate the receipt. It repairs no data. Do not set the journal to `ready`, release a hold or delete the draft through an improvised script. An authorized reconciliation procedure must establish native state, completed writes, data to preserve and any correction; back up and test that procedure on an isolated copy.

The product provides no sweeper, automatic repair or recovery by another merchant. The `/admin/b2b/carts/:id/draft-preparations` list supports authorized diagnostics. Original mode, key and optional `customer_id` remain necessary to identify the operation; a new key does not cancel an earlier creation. Test interruption, replay, injected inconsistencies and hold preservation with the actual installed composition.

### Older `ready` preparations

Journals from older versions may show `ready` without a v1 server completion receipt. They are refused with HTTP 409 and preparation state `needs_recovery`: the former status does not prove workflow completion. No migration automatically certifies these operations. Inventory and reconcile these journals before upgrading; an authorized operator procedure must establish actual effects before any correction. Do not inject a receipt to bypass this refusal.


### Company offer audiences: union upgrade

`Migration20261211120000` is an explicit business change from the historical
Company AND Company-group intersection to Company OR Company-group targeting.
For an existing native Pricing/Promotion schema, run with commercial writes
stopped before serving the new Core. Medusa's default fresh-install order runs
plugin migrations before native Pricing/Promotion. When **all** relevant native
tables are absent, this migration records an explicit fresh-install marker and
empty state; no legacy offers exist to convert. Native modules then create their
own empty tables, and new writes use the union attribute. A partially present
native schema is refused; finish native migrations and retry rather than skip
legacy offers. No migration write is deferred to application startup. This applies to existing audiences as well
as new ones; there is no selectable legacy intersection mode.

The native managed attribute `company_audience` holds `company:<id>` and
`group:<id>` tokens in one rule. The trusted purchase context computes the same
tokens from the acting Company and its current group memberships on every
calculation. No group member list is flattened into stored offer rules. Other
native conditions (purchase type, region, country, channel, dates, usage and
campaign budget) remain cumulative and unchanged. Core extensions and native
Admin rule writes cannot override this reserved attribute. The audience API
continues to accept/return `company_ids` and `company_group_ids`.

The migration archives original and applied native audience rows, values,
links and affected PriceList rule counts in `b2b_offer_audience_union_upgrade`.
Pricing's denormalized `rules_count` is recalculated. Promotion general-rule
links are replaced per promotion, preserving shared rule objects and buy/target
method links. Campaign budgets and historical Orders are not rewritten.

Legacy Promotion Company rules must use `in` and nonempty values; scalar
`company_id` also accepts `eq` (equivalent for a single acting Company). Legacy price
Company rules must contain nonempty string arrays. Unsupported operators such
as `ne`, array `company_group_ids` with `eq`, or handwritten empty rules stop the migration transaction with an
explicit error. Export and repair these rules deliberately before retrying;
they are never silently widened. Back up the database before upgrading.

A downgrade restores the exact former targeting only while the managed state
still matches the applied migration snapshot. Later audience edits, new
Company-targeted offers, deleted targets/links, or changed relevant counts make
rollback refuse rather than overwrite newer work. Export and reconcile these
changes before downgrading. Keep the archive until the deployment is accepted.
The migration is not optional: running new Core against unmigrated legacy
rules retains the old native intersection until the deployment is corrected.

### Forward repair of a shared migration identity

Early candidates gave the Core audience upgrade and the initial Company Credit schema the same native migration identity. The new forward repairs use distinct identities and inspect physical state; they preserve both original migrations and the native migration journal.

Core leaves a complete audience snapshot unchanged, runs the original upgrade only when its marker is absent, and refuses an incomplete marker before mutation. Rehearse on an isolated backup with commercial writes stopped. Do not edit the migration journal or reset data to bypass a refusal. Repair down migrations are no-ops; this does not make arbitrary historical rollback safe.
