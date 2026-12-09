---
title: "Release notes"
lang: "en"
publicURL: "https://mantajs.com/docs/changelog/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/docs/changelog.md"
---

# Release notes

Source: https://mantajs.com/docs/changelog/

What changes when you update Core, Dashboard or the quotation plugins. Check compatibility before updating.

<a id="core-1-0-5"></a>
## Core 1.0.5 / Dashboard 1.0.4

Published on npm on December 8, 2026. Core keeps the quote negotiation features and adds the audited corrections. Dashboard fixes its public TypeScript declarations, which describe its exports to your editor and compiler. Quotation and Sales Proposals remain at 1.0.0; their Core dependency accepts ^1.0.4, including 1.0.5. Before updating, read the [compatibility guide](compatibility.md).

<a id="core-1-0-4"></a>
## Core 1.0.4 / Quotation 1.0.0 / Sales Proposals 1.0.0

Published on npm on December 8, 2026. Core contains the shared quote negotiation engine. Quotation enables requests initiated by buyers; Sales Proposals enables offers initiated by merchants. This release also corrects merchant identity checks, stabilizes buyer CSV columns and preserves checkout lock ownership on retries. Dashboard was still at 1.0.3 for this release. Start with the [Quotation guide](quotation.md) or [Sales Proposals guide](sales-proposals.md).

<a id="core-1-0-2"></a>
## Core 1.0.2

This release aligns Core’s company management screens with the native Medusa Admin for Medusa 2.23.1. [Install Core](core/installation.md).

<a id="dashboard-1-0-2"></a>
## Dashboard 1.0.2

Dashboard moves from the Medusa 2.22.5 Admin base used in 1.0.1 to the official Medusa 2.23.1 Admin sources. [Install Dashboard](dashboard/installation.md).
