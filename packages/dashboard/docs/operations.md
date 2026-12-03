# Migrations, recovery and operations

Deploy built Admin assets through the host's normal Medusa build/develop path. Keep one compatible React, Router, i18n, UI and React Query runtime. Duplicate Query clients cause invisible data/provider errors; the helper adds dedupe and rejects competing dashboard aliases. Installer stores `medusa-config.*.b2b-dashboard.bak` and refuses to overwrite an existing backup. Review config changes before replacing a backup.

To remove, restore the pre-install config (preserving later host edits), remove helper import/alias and package dependency, then rebuild the host Admin. An ejected tree needs its notices, provenance and source inventory retained through upgrades. This is a frontend fork: backend migrations and plugin financial data remain owned by their packages. Monitor build inventory refusals, login/backend errors, missing Core routes and native Draft extension assets. No performance certification or automatic upgrade migration is supplied.

No measured performance or production/SLA claim is made by this reference. Set workload-specific budgets and test fresh install, upgrade, concurrent writes and interrupted requests in the target composition. See [compatibility](compatibility.md).

## Build memory

The full TypeScript declaration build covers the community dashboard source tree. On a constrained build worker, provision at least 3 GiB and an explicit Node heap, for example `NODE_OPTIONS=--max-old-space-size=2500 npm run build`. A heap exhaustion is a failed build; do not omit declaration checks or publish its partial output. Production consumers install the prebuilt archive and compile their own Admin with the host's supported build resources.
