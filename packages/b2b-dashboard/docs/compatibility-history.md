# Historical record

This page preserves an earlier edition and its original evidence. It does not qualify Core 1.0.0 or Dashboard 0.3.0. Follow [current compatibility](compatibility.md) and [current release](release.md) for the distribution candidate.

# Current local host target — Medusa 2.23.1

Use the supplied local tar archive and its checksum, exact Medusa **2.23.1** peers, UI **4.3.1**, **Node 24.14.1** and **npm 11.21.3**. No npm registry publication is claimed. `engines.node` is a minimum declaration, not a qualification of every admitted Node release.

An independent synthetic `reseller-portal` Alpha consumer has an independent local-archive installation receipt and a targeted HTTP/security recipe with 80 HTTP checks passed (2026-12-01, `reseller-portal` Alpha); these are 128 assertions within that receipt, not 128 HTTP checks. This is experimental compatibility for the tested Alpha bytes and scenarios only. It does not qualify the later Beta bytes, all APIs, native original Admin UI, other suite plugins, every composition or PALAS functional parity. Beta needs its own archive checksums, installation, security and UI acceptance. See [installation](installation.md) for the active two Core patches and [release](release.md) for distribution limits.

The host upgrade does not change the community Core/Admin snapshot provenance: **Medusa 2.22.5**, with the separately regenerated native 2.23.1 Draft adapter documented by its own provenance. Preserve the existing LICENSE/NOTICE/provenance and exclusions; installing a newer native dependency is not relicensing that snapshot.

# Historical compatibility — @b2b/dashboard 0.2.0

The historical 2.23.0 candidate targets **Medusa 2.23.0**, UI **4.3.0**, React **19.3.1** and React Router **7.18.5** where declared. The component campaign used **Node 24.14.1**, **npm 11.21.3** and **PostgreSQL 16**. That historical campaign used **TypeScript 6.0.3**. Native UI 4.3.0 includes `cva@1.0.0-beta.12`, whose optional TypeScript peer requires version 6 or newer when TypeScript is installed; 5.9.3 does not satisfy it. Use the qualified 6.0.3 compiler and verify `npm ls --all` after strict installation. Generated Vite 7 storefronts also pin development esbuild 0.28.2 for the native Vite 8 Admin peer; the storefront keeps its own compatible nested esbuild without overrides. Compiler upgrades and reuse of earlier runtime journeys require the separate compiled-output, asset and runtime-contract identity receipts. `engines.node >=22.22.0` is a declared minimum; Node 22 has not been qualified.

| Surface on the historical 2.23.0 candidate | Status |
| --- | --- |
| Eleven component builds, backend/Admin/types declarations | Passed in the component campaign; not an application integration verdict |
| Historical backend unit campaign | 732 passed, zero failed, one configuration-specific skip across ten backend packages; Dashboard and application journeys have separate receipts |
| Core clean build; two native 2.23.0 patches | Clean build passed; six targeted native patch unit tests passed |
| Fresh/upgrade SQL migrations and HTTP positive/negative scenarios | Uniform archive candidate 9 (`ee632c2`): 188 HTTP checks / ten scenarios passed; fresh/replay and seven upgrade cases passed earlier on the same schema. Bank/Company Payment Options/schedules added 402 HTTP checks; Weight Shipping and Consignment native logistics/sales/returns/recovery passed in their dedicated composition |
| Five application compositions, native Admin/UI and browser journeys | Five generated starters passed real Node24 CLI, migrations, seed and 298 HTTP assertions. Rebuilt TS6 archive candidate 11 passed native Admin and Manta creation/edit/copy, save-shipping then publish without reload, messages and PDF/XLSX downloads (7 scenarios each); page/login/minimum checks passed 21 each, price/promotion targeting and navigation modes passed. Customer → merchant native item edit/publication → customer acceptance passed with the same native Order ID (4 scenarios). Ten generated-starter browser recipes passed across all five profiles, with native Admin/Core and Core+Dashboard tested separately; supplier Native/Manta each passed the four-step RFQ negotiation and acceptance with the same native Order. This TS6 campaign replayed all ten UI recipes rather than reusing the earlier bundles; every consumer passed npm ls --all, physical archive checks, fresh/replay migrations, seed and HTTP checks. Runtime and generated-starter source 910f2e2, actual archive source 11c6d8f and helper hashes are identified separately in the receipts |
| Process/Redis restart | Candidate 6 passed idempotent HTTP checkout recovery after backend/Redis interruption, with a new SDK parent and the default in-memory workflow engine; same-parent persistent-engine recovery is not qualified |
| Independent archive compositions | Documents-only passed with Core/engine physically absent; Quotation-only and Sales-only backend compositions passed with the opposite facade physically unresolvable: RFQ or merchant draft publication, customer acceptance and replay preserved the same native Order, while initiation through the disabled facade was refused. Those receipts cover backend journeys, not a separate facade-only Admin UI campaign. A native Bank+Weight composition passed with Core/engine/payment-options physically unresolvable: 41 HTTP checks, two persisted Orders, native calculated Weight shipping and one idempotent Bank receipt/capture; post-receipt native completion refusal and authenticated Bank cart recovery are documented separately. Candidate 10 eleven-archive physical byte preflight, shared provider identity and backend boot passed. Core backend/source/schema and public-declaration identity carries forward through candidate 11. Full archive comparison found only twenty rebuilt Admin entries and two development compiler metadata changes; all new consumer Admin interfaces were therefore replayed separately |
| Volume performance and full final archive reader | Carts passed at 100/10k/100k: 12 SQL requests independent of page size and p95 below 500ms. Orders passed 100/10k/100k on candidate 10, with 100k full native Orders and 100k Companies, native projection equality and p95 below 500ms. Companies passed 100/10k and a separate 100k Search/aggregation surface profile with 10k complete Orders concentrated on its 20-row page; that profile does not claim 100k concurrent Orders. An independent reader installed the actual Core/engine/Quotation/Sales archives in a native host without the optional Bank/payment-options/Documents/Purchase/Dashboard packages, then added Documents/Purchase through strict npm installation. Fresh/replay migrations, Admin/backend builds, Company pricing and shared-cart ownership/revocation, native checkout replay, RFQ and merchant proposal acceptance, a public extension allow/refusal, four real PDF/XLSX/CSV/custom-JSON outputs, private downloads, idempotency, published-offer access/revocation and shop/Company/cart minimum overrides passed. This host reused an explicitly provisioned frozen native/third-party graph; it is not a fresh-registry resolution claim. Distribution receipts must match the final documentation-only archive checksums to their installation and identical-runtime evidence. Orders uses an explicit native-relative budget (native measured +2); the historical absolute budget of 10 SQL failed and is not claimed passed |

Legacy 2.22.5 unit suites and application receipts do not qualify this 2.23.0 candidate. No production readiness or registry publication is claimed. The final source SHA, archive checksum and independent installation receipt must identify the actual distributed bytes; page count and component builds cannot substitute for those checks.

## Historical 2.23.0 declared peers

The following constraints belong to the historical 2.23.0 edition. For the current local archive, use its own `package.json` and the active installation page; do not install the historical pins below. React is pinned to 19.3.1 in the component campaign within the declared range.

| Package | Constraint | Requirement |
| --- | --- | --- |
| `@medusajs/admin-bundler` | `2.23.0` | Required |
| `@medusajs/framework` | `2.23.0` | Required |

## Historical compatibility record

The following record describes earlier source candidates and environments only. Its successful tests, providers, compositions and limitations are retained for provenance; they do not supersede the current matrix above. Version-specific older installation advice is not an installation recipe for this edition.

# Compatibility and qualification boundary

Package `@b2b/dashboard@0.1.0` declares these exact peer requirements:

```json
{
  "@medusajs/admin-bundler": "2.22.5",
  "@medusajs/framework": "2.22.5"
}
```

Node requirement: `>=22.22.0`. Use Node22.22.0 or a host-qualified compatible release and npm supplied by that Node installation; no exact package-manager version is qualified by this documentation edit.

| Surface | Status in this edition |
| --- | --- |
| Declared Medusa baseline | 2.22.5 peer pins; declaration alone is not executed qualification |
| Historical host target Medusa 2.23.0 | Qualification in progress; fresh install/migration/HTTP/Admin/recovery matrix is not completed here |
| Storefront/checkout | Only APIs/provider behaviors documented; target application must compose and exercise its UI |
| Admin | Existing screens only; no screenshots or browser pass invented for this edition |
| Live PSP/carrier/banking | No live settlement/carrier qualification supplied |
| Third-party plugins, other platforms, multi-node load | Not generally qualified |

Historical2.22.1/2.22.5 tests describe their earlier candidate only. They are not an installation, migration or browser receipt for the then-current 2.23.0 target. Use a release-specific compatibility report before promotion.

The fork source remains native **2.22.5 MIT** even when hosted with a 2.23.0 backend. The historical 0.1 installer expected 2.22.5. The historical 0.2.0 installer inventory required the 2.23.0 host packages consistently and refused older or mixed versions; the current installer follows the current local archive’s 2.23.1 requirements. Enterprise RBAC and Admin SSO remain excluded.
