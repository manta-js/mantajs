# Migrations, recovery and operations

Run native migrations before creating cards. Back up cards/revisions with native shipping options and accepted quote snapshots. Rollback can remove tariff tables; do not drop them while live options/pinned orders reference them. Archive cards for operational removal and keep published history for accepted pins.

Monitor missing country/currency coverage, weights above maximum band, missing physical weight and missing Fulfillment dependencies. Fix catalog weight/configuration rather than inventing a free/fallback price. No carrier/provider daemon or reindex job is required. Lists are bounded100, provider selector pages cards; large option catalogs and multi-profile performance need host measurement. No throughput/latency budget has been qualified by these docs.

No measured performance or production/SLA claim is made by this reference. Set workload-specific budgets and test fresh install, upgrade, concurrent writes and interrupted requests in the target composition. See [compatibility](compatibility.md).
