# @mantajs/dashboard

A community fork of the Medusa 2.23.1 admin dashboard (`@medusajs/dashboard`)
with B2B navigation. It keeps the native pages, components, hooks, forms and
widget zones, and it replaces the `@medusajs/dashboard` entry that
`@medusajs/admin-bundler` builds. Admin extensions and plugins keep working
through the native discovery and share the dashboard's single React Query
client.

The complete 2.23.1 Admin source baseline is MIT, with the explicit Manta delta and hashes recorded in [provenance](../PROVENANCE/UPSTREAM.json). Native authentication and permission gates remain in place. See [NOTICE](../NOTICE.md) for backend Enterprise licensing boundaries.

## Requirements

A functioning, supported **Medusa 2.23.1 application**. If needed, create one using [Medusa’s official project creation guide](https://docs.medusajs.com/resources/create-medusa-app). Keep the existing application configuration. Detailed versions belong to [compatibility](compatibility.md).

## Install

```bash
npm install --strict-peer-deps @mantajs/dashboard@1.0.2
npx b2b-dashboard install          # dry run: prints the dependency inventory and the planned edit
npx b2b-dashboard install --write  # applies it, keeping medusa-config.ts.b2b-dashboard.bak
```

The installer edits nothing else, refuses to run over an existing backup, and
refuses a config that already aliases `@medusajs/dashboard`. You can also make the change by hand.

## medusa-config

Wrap the existing Admin settings rather than replacing application setup:

```ts
import { withB2BDashboard } from "@mantajs/dashboard/config"
// Inside the existing defineConfig object:
admin: withB2BDashboard({ /* existing admin options */ })
```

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

Native 2.23.1 permission providers, role/policy pages, SSO and audit Admin integrations remain present and gated. The proprietary Enterprise backend modules are not included, enabled, licensed or qualified by this package. Follow [compatibility](compatibility.md) and retain the notices. Only compositions recorded in the final archive receipt are qualified; arbitrary third-party plugins and ejected changes need their own checks.

## Development

```bash
npm run build   # dist/: ESM and CJS entries, CSS, fonts, type declarations
npm test        # node:test suites for selection, install, inventory and eject
```

## License

MIT for the code taken from upstream (see [LICENSE](../LICENSE)) and for the
changes in this package. Provenance and exclusions: [NOTICE.md](../NOTICE.md).
