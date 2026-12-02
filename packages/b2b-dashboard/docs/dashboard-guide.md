# @mantajs/dashboard

A community fork of the Medusa 2.22.5 admin dashboard (`@medusajs/dashboard`)
with B2B navigation. It keeps the native pages, components, hooks, forms and
widget zones, and it replaces the `@medusajs/dashboard` entry that
`@medusajs/admin-bundler` builds. Admin extensions and plugins keep working
through the native discovery and share the dashboard's single React Query
client.

It is not published to npm. Install it from a packed archive or from a
workspace for development. A workspace run is not an independent installation receipt; the distributable recipe uses the exact local tar archive and checksum.

Only the MIT-licensed part of upstream is included. See [NOTICE.md](../NOTICE.md)
for provenance, exclusions and their consequences.

## Requirements

- Current host Medusa `2.23.1` for `@medusajs/medusa`, `@medusajs/framework`,
  `@medusajs/admin-bundler`, `@medusajs/admin-shared`,
  `@medusajs/admin-vite-plugin`, `@medusajs/dashboard`, `@medusajs/js-sdk` and
  `@medusajs/icons`. Other versions are refused by the installer.
- UI `4.3.1`, Node `24.14.1`, npm `11.21.3`. See [compatibility](compatibility.md) for the candidate qualification scope.
- No Medusa Enterprise access control on the server (see [Limits](#limits)).

## Install

```bash
npm install --strict-peer-deps @mantajs/dashboard@1.0.0
npx b2b-dashboard install          # dry run: prints the dependency inventory and the planned edit
npx b2b-dashboard install --write  # applies it, keeping medusa-config.ts.b2b-dashboard.bak
```

The installer edits nothing else, refuses to run over an existing backup, and
refuses a config that already aliases `@medusajs/dashboard` or enables the RBAC
module. You can also make the change by hand.

## medusa-config

```ts
import { loadEnv, defineConfig } from "@medusajs/framework/utils"
import { withB2BDashboard } from "@mantajs/dashboard/config"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

function requiredEnv(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: requiredEnv("JWT_SECRET"),
      cookieSecret: requiredEnv("COOKIE_SECRET"),
    },
  },
  admin: withB2BDashboard({
    backendUrl: process.env.MEDUSA_BACKEND_URL,
    // Your own Vite options are kept and receive the admin-bundler base config.
    vite: () => ({ server: { allowedHosts: [".example.com"] } }),
  }),
})
```

`withB2BDashboard(admin, options?)` returns your `admin` options with a `vite`
callback that:

- calls your `vite` callback first and keeps its result;
- aliases `@medusajs/dashboard`, `/components`, `/hooks`, `/lib` and `/css` to
  this package, so plugins that import `@medusajs/dashboard` get the fork;
- deduplicates React, React Router, react-i18next, React Query and
  `@medusajs/ui` so that the app, your extensions and plugins share one
  provider tree and one query client;
- stops the build if your config or a Vite plugin points
  `@medusajs/dashboard` elsewhere.

`admin.disable: true` is passed through unchanged.

Options:

| Option    | Default | Effect                                                     |
| --------- | ------- | ---------------------------------------------------------- |
| `ejected` | none    | Path of an ejected copy, relative to the project directory |
| `cwd`     | `process.cwd()` | Base directory for `ejected`                       |

Generate separate unpredictable JWT and cookie secrets in the host’s secret manager and provide `JWT_SECRET` and `COOKIE_SECRET` before starting the application. Missing values stop this example; no shared fallback is supplied. Preserve the existing host CORS and authentication settings.

## Extensions

Widgets, routes and settings pages in `src/admin` are discovered by the native
admin bundler, as with `@medusajs/dashboard`:

```tsx
// src/admin/widgets/order-note.tsx
import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Container, Heading, Text } from "@medusajs/ui"
import { DetailWidgetProps, AdminOrder } from "@medusajs/framework/types"

const OrderNote = ({ data }: DetailWidgetProps<AdminOrder>) => (
  <Container>
    <Heading level="h2">Note</Heading>
    <Text size="small">Order {data.display_id}</Text>
  </Container>
)

export const config = defineWidgetConfig({ zone: "order.details.after" })

export default OrderNote
```

The `permissions` field that upstream accepts on menu items is accepted and
ignored: the Medusa server decides what each request may do.

A route page whose path starts with `/b2b/` and that has a menu entry is listed
in the B2B section of the menu:

```tsx
// src/admin/routes/b2b/reports/page.tsx
import { defineRouteConfig } from "@medusajs/admin-sdk"
import { DocumentText } from "@medusajs/icons"
import { Container, Heading } from "@medusajs/ui"

const Reports = () => (
  <Container>
    <Heading>Reports</Heading>
  </Container>
)

export const config = defineRouteConfig({ label: "Reports", icon: DocumentText })

export default Reports
```

## B2B space

The B2B space needs the Manta Core plugin on the server. It reads and writes
through the plugin's `/admin/b2b/*` routes. Without the plugin, the commerce
settings answer 404 and the dashboard shows the native menu.

**Commerce mode.** _Settings > Commerce_ stores the mode on the server through
`/admin/b2b/settings/commerce`. The browser keeps no copy outside the query
cache.

| Mode             | Menu                                                                                                                                                        |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mixed`          | The shared catalog first, then a **B2C** section (Orders, Customers, Price lists, Promotions) and a **B2B** section (Orders, Companies, Price lists, Promotions) |
| `b2b_only`       | The shared catalog, then the B2B entries without headings. B2C order, draft, customer, price list and promotion pages redirect to their B2B page, and customer groups to company groups          |

Users who may not read the settings (403) get the `mixed` menu. The server
still decides what they may do.

**B2B pages.** The menu links to the Admin routes registered by installed
plugins. Manta Core registers its order, draft, company, buyer, reservation,
price list and promotion pages and their action routes. Both Admin shells
load the same registrations. The Core pages and their clients use the
scoped Admin APIs. The dashboard places the registered links according to the
store's commerce mode and keeps the route breadcrumbs.

The global search of the B2B space queries `/admin/b2b/search`, and its "all"
area names every registered search entity. The B2C search keeps the native
request.

The B2B sidebar de-duplicates the registered menu links it already displays.
Route and action components remain in the plugin registry.

## Eject

```bash
npx b2b-dashboard eject                 # copies the sources into ./b2b-dashboard
```

The copy contains `src/`, the notices, the provenance manifest, the Tailwind
preset and `EJECTED.json`, which lists every file with its hash and the
dependency inventory. The command never overwrites an existing directory,
refuses to write inside `src/admin`, and runs the license scan on the copy
before keeping it.

Then select the copy:

```ts
admin: withB2BDashboard({ /* ... */ }, { ejected: "./b2b-dashboard" }),
```

The admin build now compiles `./b2b-dashboard/src` directly, including its
stylesheet. Edit any file there, for example a label in
`b2b-dashboard/src/i18n/translations/en.json`, and run `medusa build` or
`medusa develop`.

## Other commands

```bash
npx b2b-dashboard inventory [--ejected ./b2b-dashboard]  # imported packages, expected and installed versions
npx b2b-dashboard scan [dir | archive.tgz]               # license scan of a tree or a packed archive
```

Each command prints a JSON report and exits with a non-zero code when it finds
a blocking problem.

## Limits

- **No Medusa Enterprise access control.** Role, policy and permission screens,
  route guards and the permission hooks are Enterprise materials and are not
  included or imitated. Every control of the native screens stays visible; the
  Medusa server authorizes each request, and its refusals are shown as errors.
  When the server has the RBAC module installed, the dashboard shows that it
  does not support it and offers to log out.
- **No admin single sign-on.** Login is by email and password. When SSO
  providers are configured, the login page says they are not supported.
- **Host target Medusa 2.23.1; community snapshot provenance 2.22.5.** The final archive needs its own qualification; earlier receipts do not qualify all compositions. Preserve the existing license and provenance notices.
- Only the compositions recorded in the project evidence have been built. No
  general compatibility with third-party plugins is claimed.

## Development

```bash
npm run build   # dist/: ESM and CJS entries, CSS, fonts, type declarations
npm test        # node:test suites for selection, install, inventory and eject
```

## License

MIT for the code taken from upstream (see [LICENSE](../LICENSE)) and for the
changes in this package. Provenance and exclusions: [NOTICE.md](../NOTICE.md).
