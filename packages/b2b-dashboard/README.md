# Manta Dashboard 1.0.1

Optional MIT community fork of the Medusa Admin navigation, with shared catalog pages and separate B2C/B2B spaces. **Core owns the company pages, APIs and business rules.** Core also runs in the native Medusa Admin without this Dashboard.

Version **1.0.1** for **Medusa 2.23.1**, **UI 4.3.1** and **React 19.3.1**. The reference toolchain is **Node 24.14.1** and **npm 11.21.3**. Keep the native package versions aligned and follow the [installation prerequisites](docs/installation.md) and [compatibility reference](docs/compatibility.md).

## Install in an existing Medusa application

Keep the host database, HTTP/auth configuration and native packages aligned at2.23.1. Install the exact npm package version and retain its integrity in the application lockfile. The package needs no backend plugin registration or migration; install Core separately for Company APIs/pages.

```sh
npm install @mantajs/dashboard@1.0.1
```

Wrap the existing `admin` options in `medusa-config.ts`:

```ts
import { withB2BDashboard } from "@mantajs/dashboard/config"
// Within the existing defineConfig object:
admin: withB2BDashboard({ /* existing admin options */ })
```

```sh
npx medusa build
npx medusa develop
```

The helper composes the host Vite callback, selects the fork and deduplicates shared providers. Preserve `admin.storefrontUrl` for customer payment links. The optional CLI installer is documented in [installation](docs/installation.md).

## Behavior and limits

- Core’s Settings → Commerce stores `mixed` or `b2b_only` on the server. Navigation visibility grants no permission.
- Native widgets, routes and settings use normal plugin discovery and share one React Query client.
- Without Core, the Company settings endpoint is absent and the native menu remains available.
- Enterprise permission/RBAC code and Admin SSO are excluded. The community Dashboard refuses an RBAC-enabled backend; use the licensed native Admin for that configuration.
- `npx b2b-dashboard eject` copies the editable sources and notices into the consumer; it never overwrites an existing destination.

Read [the reference](docs/index.md), [compatibility](docs/compatibility.md), [1.0.1 release notes](docs/release.md) and [ejection/extension guide](docs/dashboard-guide.md). Preserve [LICENSE](LICENSE), [NOTICE](NOTICE.md) and provenance in redistributions.
