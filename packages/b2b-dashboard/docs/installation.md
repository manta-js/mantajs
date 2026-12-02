# Install Dashboard from npm


Use an existing native Medusa 2.23.1 application. The campaign toolchain is Node24.14.1/npm11.21.3; engines declare a minimum rather than every qualified runtime. This is the1.0.0 distribution candidate; final qualification belongs to its archive receipt. Public distribution uses the npm registry exclusively; the site does not distribute tarballs. Install the exact package version below. Its `dist` entries/declarations/CSS, config helpers and CLI must be included. Run in the consumer application:

## Native host alignment before npm installation

In the existing Medusa application, preserve its database, HTTP and CORS configuration, then align the native peers before installing the npm package:

```sh
npm install '@medusajs/admin-bundler@2.23.1' '@medusajs/framework@2.23.1'
```

```sh
npm install --strict-peer-deps @mantajs/dashboard@1.0.0
npm install --save-dev --save-exact typescript@6.0.3
npm ls --all
npx b2b-dashboard inventory
npx b2b-dashboard install
npx b2b-dashboard install --write
npx medusa build
npx medusa develop
```

`install` alone is dry-run; `--write` only edits the `admin` config property, adding `withB2BDashboard`, with a `.b2b-dashboard.bak` backup. The installer needs TypeScript resolvable from host or package; use TypeScript 6.0.3 in the consumer to satisfy the optional compiler peer of the native UI dependency. Run `npm ls --all` and require a clean peer graph; a successful `npm install --strict-peer-deps` alone does not prove every pre-existing optional peer is valid. Inventory expects native Medusa 2.23.1 packages. Medusa 2.23.1 is the current host target; CLI/build checks do not qualify the integrated Admin journey. Keep host database/HTTP credentials and CORS. No backend migration is added by this fork; migrate the native host/plugins as needed and create a native merchant User before login.

Manual equivalent:

```ts
import { withB2BDashboard } from "@mantajs/dashboard/config"
// Within the existing defineConfig object:
// admin: withB2BDashboard({ backendUrl: process.env.MEDUSA_BACKEND_URL })
```

The helper options are `ejected?:string`, `cwd?:string` (default current project directory). It retains user Vite callback, installs dashboard aliases and deduplicates shared providers. `admin.disable:true` is preserved. No plugin registration is needed for the dashboard. Core plugin registration is needed for B2B APIs and registered company pages. Native widgets/routes/settings discovery remains intact. Draft Orders are native Medusa functionality; native 2.23.1 already supplies its seven extension assets. No Draft restoration patch is required. The vendored Dashboard source remains based on 2.22.5.

Read the [walkthrough](dashboard-guide.md) for full `defineConfig`, widget/route and ejection examples. Run a [synthetic use case](use-cases.md). To upgrade/removal, preserve config backup/ejected changes/notices, restore the desired host configuration, change dependencies and rebuild; no schema rollback is provided. See [operations](operations.md).


Install the required published packages together in one npm resolution; add optional packages only for features being configured. Never use `--force` or `--legacy-peer-deps`. Contributor-only resolver/effect/AJV build workarounds are not plugin production dependencies. Keep the application lockfile and verify the package identity and npm integrity from the release receipt.

Install exactly @mantajs/dashboard@1.0.0; do not substitute another version or download an archive from the site.
