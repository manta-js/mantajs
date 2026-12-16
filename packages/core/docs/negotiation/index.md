# Backend negotiation — Core 1.1.0-alpha.3

[Core reference](../index.md) · [Compatibility](compatibility.md)

`@mantajs/core@1.1.0-alpha.3` contains the shared negotiation engine: commercial records, revisions, published snapshots, decisions and concurrency/recovery guards backed by native Medusa Draft Orders. Core adds no negotiation menu, page or widget.

`@mantajs/quotation@1.1.0-alpha.3` enables customer requests; `@mantajs/sales-proposals@1.1.0-alpha.3` enables merchant proposals. These facades require Core `1.1.0-alpha.3`. Each facade owns its UI and enables its origin; both use one engine. A custom backend plugin can enable an origin through the [extension contract](extensions.md).

Core 1.1.0-alpha.3 separates [commercial acceptance and actual placement](acceptance.en.md), also explained [in French](acceptance.fr.md). Acceptance creates no Order or payment; placement converts the actual native Draft under current roles and authorization.

Integrate through [domain](overview.md), [installation](installation.md), [API](api.md) and [use cases](use-cases.md). Extend through [data](data.md), [exports](extensions.md) and [security](security.md). Operate through [recovery](operations.md), [compatibility](compatibility.md) and [release](release.md). The [detailed reference](reference.md) covers transfer, follow-up and confirmation. [Documents](documents.md) and [transactional delivery](delivery.md) are optional.

The engine includes terminal retained RFQ cancellation, reversible pending native editing and a separate native payment display. It does not provide arbitrary workflows, multiple approvals or signatures. This is a launch candidate; registry availability remains unverified. The [historical negotiation recipe receipt](../recipe-verification.json) covers 115 HTTP checks against its compared earlier runtime bytes; it does not qualify Core 1.2 or the new two-phase journey. Earlier1.0.3 receipts and screenshots remain historical; final distribution, browser and cold npm qualification are separate.
