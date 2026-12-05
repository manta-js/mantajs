# Backend negotiation — Core 1.0.4 candidate

[Core reference](../index.md) · [Compatibility](compatibility.md)

`@mantajs/core@1.0.4` contains the shared negotiation engine: commercial records, revisions, published snapshots, decisions and concurrency/recovery guards backed by native Medusa Draft Orders. Core adds no negotiation menu, page or widget.

`@mantajs/quotation@1.0.0` enables customer requests; `@mantajs/sales-proposals@1.0.0` enables merchant proposals. These candidates require Core `^1.0.4`. Each facade owns its UI and enables its origin; both use one engine. A custom backend plugin can enable an origin through the [extension contract](extensions.md).

Integrate through [domain](overview.md), [installation](installation.md), [API](api.md) and [use cases](use-cases.md). Extend through [data](data.md), [exports](extensions.md) and [security](security.md). Operate through [recovery](operations.md), [compatibility](compatibility.md) and [release](release.md). The [detailed reference](reference.md) covers transfer, follow-up and confirmation. [Documents](documents.md) and [transactional delivery](delivery.md) are optional.

This edition adds terminal retained RFQ cancellation, reversible pending native editing and a separate native payment display. It does not provide arbitrary workflows, multiple approvals or signatures. Current-edition qualification is pending the exact candidate/archive receipt. Earlier 1.0.3 receipts and screenshots remain historical; these pages announce no npm publication.
