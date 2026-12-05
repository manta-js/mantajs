# Native HTTP / SQL scaling regression

`http-scaling.mjs` uses actual authenticated Medusa HTTP and PostgreSQL
`pg_stat_statements` (all connections in the dedicated fixture database). It does
not provision databases or replace business services.

The integration fixture supplies these environment variables:

- `PERFORMANCE_APP_ROOT`: application directory with physical installed archives,
  `pg` dependency, and a private `.demo.json` containing synthetic merchant credentials.
- `DATABASE_URL`: strict loopback PostgreSQL database
  `medusa_suite_performance_223`.
- `PERFORMANCE_DATASET`: 100, 10000, or 100000 genuine native Orders, Carts and
  Companies, including line items, versioned summaries and company contexts.
- `PERFORMANCE_OUTPUT`: receipt path outside the repository.
- `PERFORMANCE_BASE_URL`: loopback backend, default `http://127.0.0.1:9979`.
- Optional `PERFORMANCE_RESOURCES`: comma-separated `orders,companies,carts`
  (default all), allowing dense 100k resource phases with explicit counts while
  protecting the integration disk reserve.
- Optional `PERFORMANCE_SAMPLES` (default 40, minimum 20) and
  `PERFORMANCE_WARMUP` (default 5, minimum 3).
- Optional `PERFORMANCE_COLD_ENDPOINT`: `carts_baseline_20` or
  `carts_candidate_20`; the fixture must restart the backend before this run.

The fixture provides baseline/candidate cart handlers under
`/admin/performance/carts/{baseline,candidate}`, each with the same native merchant
identity, Core read policy and global scope guard as `/admin/b2b/carts`.
The baseline handler must come from the explicitly pinned pre-batching source.
The official route is independently exercised. Response DTOs and pagination must
match exactly, and candidate SQL calls must remain constant at page sizes 1/20/100.
There is no invented absolute SQL ceiling for Carts.

Warm measurements report raw timings, p50/p95, mean, standard deviation and range.
Candidate/official p95 must remain below 500 ms, In the default historical mode, Orders must use at most 10 total
SQL calls, and Companies must enrich page counts with one aggregate query.
Transaction/control statements are retained in total calls and reported separately
from data calls. Baseline latencies are informational. A measured idle window
exposes background SQL. A process-cold single request is not a cold-cache p95;
PostgreSQL and OS caches are not flushed.

Execute with the project's absolute Node binary inside its Factory runner. Keep
archive hashes, source identity, dataset integrity/counts, server logs, SQL receipts
and resource guards with the integration evidence outside this repository.

`native-orders-comparison.mjs` separates the public native
`getOrdersListWorkflow` cost from Core company attribution. Its fixture route
`/admin/performance/orders/native` uses native User authentication and the native
Admin order validator/query configuration. The test selects the exact twenty IDs
returned by Core, preserves the same default Admin fields, and compares every
native projection value after removing only `company` and `b2b_context`. It records
three SQL samples and twenty warm latency samples for each endpoint, without
creating a new native/scoped SLA. The native ID-filtered count is twenty while
Core counts the global company-order selection; latency comparisons state this
limit explicitly. Run it with the same app/output/database environment variables
above. The absolute result is always retained; only the explicit versioned mode below applies its approved exception.

The default Orders gate remains the historical absolute10SQL mode. An explicit
`PERFORMANCE_ORDERS_BUDGET=native-relative-v1` selects the versioned
[Root-approved exception](orders-budget.json): Core global calls must not exceed
the freshly measured native workflow by more than two. The native baseline is
measured in this same recipe on the same twenty IDs and effective default fields;
no historical constant13 is accepted as a substitute. Receipts retain the absolute
10-query result and the exception reason, native raw SQL, projection equality and
relative result. Scoped Company reads remain informational with observed Company
lookup calls reported separately. The 500 ms p95 gate is unchanged. The earlier
absolute 10 failures remain historical failures.

`PERFORMANCE_COMPANY_PROFILE=directory-hotspot-v1` selects the separately
Root-approved [Companies surface protocol](company-surface-profile.json).
The directory has100000synthetic Companies and a real complete native Search
index. Its10000native Orders retain their line items, versioned summaries and
attributions. The measured page contains one Company with9981Orders and nineteen
with one each; the test checks the exact page IDs and every expected count against
the fixture's `.company-expectations.json`. The receipt records this distribution.
The old common100kCompanies/100kOrders profile remains unmeasured and is never
implicitly qualified. Independent Orders scaling still requires100kcomplete
Orders. Without this explicit Company mode, the original one-Order-per-Company
expectation remains unchanged. Companies uses Search even without `q`; its native
reindex must not be omitted. This protocol claims no text-search SLA.
