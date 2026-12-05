# Current compatibility — @b2b/purchase-rules 0.1.0

The current candidate targets **Medusa 2.23.0**, UI **4.3.0**, React **19.3.1** and React Router **7.18.5** where declared. The component campaign used **Node 24.14.1**, **npm 11.21.3** and **PostgreSQL 16**. The current compiler is **TypeScript 6.0.3**. Native UI 4.3.0 includes `cva@1.0.0-beta.12`, whose optional TypeScript peer requires version 6 or newer when TypeScript is installed; 5.9.3 does not satisfy it. Use the qualified 6.0.3 compiler and verify `npm ls --all` after strict installation. Generated Vite 7 storefronts also pin development esbuild 0.28.2 for the native Vite 8 Admin peer; the storefront keeps its own compatible nested esbuild without overrides. Compiler upgrades and reuse of earlier runtime journeys require the separate compiled-output, asset and runtime-contract identity receipts. `engines.node >=22.22.0` is a declared minimum; Node 22 has not been qualified.

| Surface on the current candidate | Status |
| --- | --- |
| Eleven component builds, backend/Admin/types declarations | Passed in the component campaign; not an application integration verdict |
| Current backend unit campaign | 732 passed, zero failed, one configuration-specific skip across ten backend packages; Dashboard and application journeys have separate receipts |
| Core clean build; two native 2.23.0 patches | Clean build passed; six targeted native patch unit tests passed |
| Fresh/upgrade SQL migrations and HTTP positive/negative scenarios | Uniform archive candidate 9 (`ee632c2`): 188 HTTP checks / ten scenarios passed; fresh/replay and seven upgrade cases passed earlier on the same schema. Bank/Company Payment Options/schedules added 402 HTTP checks; Weight Shipping and Consignment native logistics/sales/returns/recovery passed in their dedicated composition |
| Five application compositions, native Admin/UI and browser journeys | Five generated starters passed real Node24 CLI, migrations, seed and 298 HTTP assertions. Rebuilt TS6 archive candidate 11 passed native Admin and Manta creation/edit/copy, save-shipping then publish without reload, messages and PDF/XLSX downloads (7 scenarios each); page/login/minimum checks passed 21 each, price/promotion targeting and navigation modes passed. Customer → merchant native item edit/publication → customer acceptance passed with the same native Order ID (4 scenarios). Ten generated-starter browser recipes passed across all five profiles, with native Admin/Core and Core+Dashboard tested separately; supplier Native/Manta each passed the four-step RFQ negotiation and acceptance with the same native Order. This TS6 campaign replayed all ten UI recipes rather than reusing the earlier bundles; every consumer passed npm ls --all, physical archive checks, fresh/replay migrations, seed and HTTP checks. Runtime and generated-starter source 910f2e2, actual archive source 11c6d8f and helper hashes are identified separately in the receipts |
| Process/Redis restart | Candidate 6 passed idempotent HTTP checkout recovery after backend/Redis interruption, with a new SDK parent and the default in-memory workflow engine; same-parent persistent-engine recovery is not qualified |
| Independent archive compositions | Documents-only passed with Core/engine physically absent; Quotation-only and Sales-only backend compositions passed with the opposite facade physically unresolvable: RFQ or merchant draft publication, customer acceptance and replay preserved the same native Order, while initiation through the disabled facade was refused. Those receipts cover backend journeys, not a separate facade-only Admin UI campaign. A native Bank+Weight composition passed with Core/engine/payment-options physically unresolvable: 41 HTTP checks, two persisted Orders, native calculated Weight shipping and one idempotent Bank receipt/capture; post-receipt native completion refusal and authenticated Bank cart recovery are documented separately. Candidate 10 eleven-archive physical byte preflight, shared provider identity and backend boot passed. Core backend/source/schema and public-declaration identity carries forward through candidate 11. Full archive comparison found only twenty rebuilt Admin entries and two development compiler metadata changes; all new consumer Admin interfaces were therefore replayed separately |
| Volume performance and full final archive reader | Carts passed at 100/10k/100k: 12 SQL requests independent of page size and p95 below 500ms. Orders passed 100/10k/100k on candidate 10, with 100k full native Orders and 100k Companies, native projection equality and p95 below 500ms. Companies passed 100/10k and a separate 100k Search/aggregation surface profile with 10k complete Orders concentrated on its 20-row page; that profile does not claim 100k concurrent Orders. An independent reader installed the actual Core/engine/Quotation/Sales archives in a native host without the optional Bank/payment-options/Documents/Purchase/Dashboard packages, then added Documents/Purchase through strict npm installation. Fresh/replay migrations, Admin/backend builds, Company pricing and shared-cart ownership/revocation, native checkout replay, RFQ and merchant proposal acceptance, a public extension allow/refusal, four real PDF/XLSX/CSV/custom-JSON outputs, private downloads, idempotency, published-offer access/revocation and shop/Company/cart minimum overrides passed. This host reused an explicitly provisioned frozen native/third-party graph; it is not a fresh-registry resolution claim. Distribution receipts must match the final documentation-only archive checksums to their installation and identical-runtime evidence. Orders uses an explicit native-relative budget (native measured +2); the historical absolute budget of 10 SQL failed and is not claimed passed |

Legacy 2.22.5 unit suites and application receipts do not qualify this 2.23.0 candidate. No production readiness or registry publication is claimed. The final source SHA, archive checksum and independent installation receipt must identify the actual distributed bytes; page count and component builds cannot substitute for those checks.

## Declared peers

Use these constraints from this edition’s `package.json`; do not bypass peer resolution. React is pinned to 19.3.1 in the component campaign within the declared range.

| Package | Constraint | Requirement |
| --- | --- | --- |
| `@medusajs/framework` | `2.23.0` | Required |
| `@medusajs/medusa` | `2.23.0` | Required |
| `@medusajs/admin-sdk` | `2.23.0` | Required |
| `@medusajs/ui` | `4.3.0` | Required |
| `@medusajs/icons` | `2.23.0` | Required |
| `react` | `^19.3.1` | Required |
| `react-dom` | `^19.3.1` | Required |
| `react-router-dom` | `7.18.5` | Required |
| `@mantajs/core` | `0.3.0` | Required |

## Historical compatibility record

The following record describes earlier source candidates and environments only. Its successful tests, providers, compositions and limitations are retained for provenance; they do not supersede the current matrix above. Version-specific older installation advice is not an installation recipe for this edition.

# Compatibility and qualification

Candidate targets Medusa/framework/Admin SDK 2.22.5, UI4.2.12, Core0.2.0 and Node>=22.22.0. Exact peers are in package.json. Other Medusa versions, Enterprise RBAC, third-party checkout replacements and multi-store isolation are not qualified by this document.

The integration requires the Core candidate whose native completeCartWorkflow validation invokes the purchase extension for attributed Company carts, including direct native completion. The older Core implementation that skips the registry on its native B2B branch is **incompatible** with complete enforcement. Matching the semver alone is insufficient before the fixed runtime is released; use the candidate archive/receipt identified by the suite qualification.

| Surface | Current statement |
| --- | --- |
| Pure amount/precedence domain | 13 domain/runtime contract tests passed in the worker candidate; final suite SHA receipt required |
| Privileged write/evaluation orchestration | Contract tests and native PostgreSQL module service passed locally |
| Native/Core complete-cart bypass | Fixed Core candidate required; integrated receipt required |
| PostgreSQL fresh/upgrade/CAS/rollback | Fresh/replay, preservation of unrelated rows, decimal/idempotence/CAS, nonempty down refusal and empty down/up passed with native migration runner + module service; full app upgrade remains a separate suite check |
| Admin Medusa / Manta Dashboard | Native components supplied; browser/capture receipt required |
| Storefront / real checkout | Host integration and integrated receipt required |
| Five starter compositions | No success claimed before suite receipt |
| Production/npm publication | Not published by this document |

This is development documentation. The final candidate's compatibility matrix must replace pending entries with actual archive fingerprints, version/provider/composition and scenario receipts. A unit test using an in-memory adapter does not prove PostgreSQL or a real checkout. A screenshot does not prove authorization or workflow behavior.


Native Admin API-key support in this candidate is pinned to Medusa2.22.5 semantics: authenticate user/api-key produces actor_type api-key for secret Basic authentication; revoked_at may be a future deadline. The native authorization adapter must be used by the dedicated middleware; the older Core User-only adapter is incompatible with API-key requests. Enterprise/native RBAC remains delegated without changing the key actor; role configuration must be qualified in the host composition.


Worker evidence for the actor-attribution update (2.22.5): native PostgreSQL fresh/replay and incremental upgrade preserved the historical User row/fingerprint; the real native API Key module and Basic middleware authenticated a secret key, recorded its own actor ID, accepted future revocation and refused it after expiry. Rollback refused to lose API-key audit attribution. This is not a full application HTTP-dispatcher or Enterprise role-graph qualification; the suite receipt must additionally verify the composed dedicated middleware and endpoints.
