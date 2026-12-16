# Compatibility — Core 1.1.0-alpha.3 negotiation candidate

[Reference](index.md) · [Installation](installation.md) · [Core compatibility](../compatibility.md)

| Component | Candidate target |
| --- | --- |
| Backend engine | `@mantajs/core@1.1.0-alpha.3` |
| Business facades | Quotation 1.0.1 and/or Sales Proposals 1.0.1, Core dependency/peer `^1.1.0` |
| Medusa/framework/Admin SDK and declared native packages | 2.23.1 |
| UI | 4.3.1 |
| React / React DOM | 19.3.1 target journeys |
| React Router | 7.18.5 |
| Qualification toolchain target | Node 24.14.1, npm 11.21.3, TypeScript 6.0.3 |
| Persistence | PostgreSQL, native modules and Core colocated |
| Optional navigation | Public Manta Dashboard 1.0.4, requalified; qualify this composition separately |

Align native peers and keep one React/ExtensionContext identity. No installed/native file patch is required. Core supplies the engine without negotiation screens/origins; facades or a custom backend capability enable each origin. This edition adds cancelled status, pending-edit guards and native payment display; it does not supply arbitrary workflows, multiple approvals or an extra ACL engine.

Documents, Company Payment Options, Bank Transfer and Sales Representative have independent versions/receipts. Without Sales Representative there is no portfolio filter. Installing a package qualifies no external provider. Synthetic system payment does not certify a real PSP; Linux OSS tests do not certify Enterprise/RBAC, SMTP, S3, Medusa Cloud Search or an SLA. The Node minimum is not qualification of every admitted version.

**Current-edition qualification is pending.** The final receipt must bind exact SHA/archive hashes to Core-only, each facade alone and both together, fresh/upgrade/replayed migrations, access refusals, concurrency/recovery and both Admins. Historical 1.0.3/earlier receipts, counts and screenshots retain their original scope and cannot qualify 1.1.0. No registry publication is asserted here.
