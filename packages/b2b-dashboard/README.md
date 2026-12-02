# Manta Dashboard 1.0.0

Optional MIT community fork of the Medusa Admin navigation, with shared catalog pages and separate B2C/B2B spaces. **Core owns the company pages, APIs and business rules.** Core also runs in the native Medusa Admin without this Dashboard.

Version **1.0.0** for **Medusa 2.23.1**, **UI 4.3.1** and **React 19.3.1**. The verified toolchain is **Node 24.14.1** and **npm 11.21.3**. Keep the native package versions aligned and follow the [installation prerequisites](docs/installation.md) and [compatibility reference](docs/compatibility.md).

## Install in an existing Medusa application

Keep the host database, HTTP/auth configuration and native packages aligned at2.23.1. Install the exact npm package version and retain its integrity in the application lockfile. The package needs no backend plugin registration or migration; install Core separately for Company APIs/pages.

```sh
npm install --save-dev --save-exact typescript@6.0.3
npm install --strict-peer-deps @mantajs/dashboard@1.0.0
npm ls --all
npx b2b-dashboard inventory
npx b2b-dashboard install
npx b2b-dashboard install --write
npx medusa build
npx medusa develop
```

`install` alone prints the dependency inventory and planned edit. `--write` wraps the existing `admin` options with `withB2BDashboard` and preserves a `.b2b-dashboard.bak` backup. Review that edit before applying it. The installer refuses incompatible native versions, competing dashboard aliases and an existing backup. [Full installation](docs/installation.md).

The manual helper is `withB2BDashboard` from `@mantajs/dashboard/config`. It composes the host Vite callback, selects the fork and deduplicates shared providers. Preserve `admin.storefrontUrl` when customer payment links need the host’s configured storefront origin.

## Behavior and limits

- Core’s Settings → Commerce stores `mixed` or `b2b_only` on the server. Navigation visibility grants no permission.
- Native widgets, routes and settings use normal plugin discovery and share one React Query client.
- Without Core, the Company settings endpoint is absent and the native menu remains available.
- Enterprise permission/RBAC code and Admin SSO are excluded. The community Dashboard refuses an RBAC-enabled backend; use the licensed native Admin for that configuration.
- `npx b2b-dashboard eject` copies the editable sources and notices into the consumer; it never overwrites an existing destination.

Read [the reference](docs/index.md), [compatibility](docs/compatibility.md), [1.0.0 release notes](docs/release.md) and [ejection/extension guide](docs/dashboard-guide.md). Preserve [LICENSE](LICENSE), [NOTICE](NOTICE.md) and provenance in redistributions.
