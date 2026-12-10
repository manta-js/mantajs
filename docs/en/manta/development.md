---
title: "Develop a Manta application"
lang: en
status: candidate-preview
---

# Develop a Manta application

Compose the backend, Admin and optional storefront, then extend the solution with public Medusa and Manta contracts.

<a id="project"></a>
## One versioned client project

The candidate CLI assembles a versioned client monorepo with a Medusa backend and Admin. It offers two commerce modes, B2B and mixed, and an optional storefront. It currently offers no starter or plugin selection. The storefront has one canonical repository per starter: manta-js/starter-manta is the first. Its source access follows the repository’s actual visibility and licence. The CLI candidate is not yet available through npm.

<a id="components"></a>
## Understand the components

Use [Core](../core.md) for company data, Buyer membership, admission and purchasing context. Keep native Medusa auth: Customer for storefront customers, User for merchant staff. [Dashboard](../dashboard.md) organises the merchant Admin navigation for B2B or mixed commerce; it is not the customer storefront and does not grant purchasing permissions. Catalogue, pricing, payments and Orders remain Medusa primitives.

<a id="extend"></a>
## Add business extensions deliberately

[Quotation](../quotation.md) adds buyer quote requests; [Sales Proposals](../sales-proposals.md) adds merchant offers. They use Core’s shared negotiation engine. Their published 1.0.0 guides describe their own qualified versions; this application candidate does not qualify every extension combination. [Documents](https://mantajs.com/docs/medusa-plugins/documents/) is a separate generic Medusa plugin for PDF, Excel and CSV. Its installation, file access and operational contracts remain in its own documentation; the future @mantajs/documents npm package is not published.

<a id="reference"></a>
## Use the public contracts

For an existing Medusa application, follow [published Core installation](../core/installation.md) and [Dashboard installation](../dashboard/installation.md). Then use the [Core API](../core/api.md), [data model](../core/data-model.md) and [extension reference](../core/extending.md). Check [version compatibility](../compatibility.md) before composing packages. Read the [current GitHub sources](https://github.com/manta-js/mantajs) and [documentation sources](https://github.com/manta-js/mantajs/tree/main/docs). Candidate source availability, npm distribution and the deployed website are distinct states.

