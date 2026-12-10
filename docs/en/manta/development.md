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

## Create and customise a candidate project

Obtain the prepared create-manta-app-0.3.0-fork.0.tgz archive from the maintainer and place it in your working directory. It contains the pinned application snapshot and candidate packages; this is a local archive trial, not an npm release. Prepare Node 24.x, npm, Git 2.28 or later and a running local PostgreSQL instance. The interactive creator asks for the project name, B2B or mixed mode, optional storefront, merchant email and database setup. Choose an isolated test database.

```bash
npx --package ./create-manta-app-0.3.0-fork.0.tgz create-manta-app my-shop
# After stopping the initial development servers, restart them with:
cd my-shop
npm run dev
```

The creator installs and initialises the project, then starts the selected development servers. With the storefront selected, open http://localhost:8000 and the merchant Admin at http://localhost:9000/app. The private merchant invitation is in apps/backend/.starter/admin-invitation.txt. Use it to set the merchant password, then follow [the trial journey](../quickstart.md). After stopping the initial servers, run npm run dev from the generated project to restart them. Dependency download and database readiness affect the initial duration.

For a first storefront change, edit the metadata title and description in apps/storefront/src/app/layout.tsx, then reload the browser and inspect the page title. The storefront composition lives in apps/storefront/src/components/storefront.tsx; the route entry is apps/storefront/src/app/[[...slug]]/page.tsx. These paths exist only when the optional storefront is included. Keep authorisation and company context checks when customising the interface.

If installation fails, keep the generated project, inspect apps/backend/.env and follow the generated README to repeat the failed stage: npm ci with a lock, npm run setup, then npm run dev. Maintainers build the archive from the backend sources in mantajs and the separately pinned starter-manta repository; see the [creator README](https://github.com/manta-js/mantajs/tree/main/packages/create-manta-app#maintainer-packaging) for the actual two-repository bundling procedure.

<a id="components"></a>
## Understand the components

Use [Core](../core.md) for company data, Buyer membership, admission and purchasing context. Keep native Medusa auth: Customer for storefront customers, User for merchant staff. [Dashboard](../dashboard.md) organises the merchant Admin navigation for B2B or mixed commerce; it is not the customer storefront and does not grant purchasing permissions. Catalogue, pricing, payments and Orders remain Medusa primitives.

<a id="extend"></a>
## Add business extensions deliberately

[Quotation](../quotation.md) adds buyer quote requests; [Sales Proposals](../sales-proposals.md) adds merchant offers. They use Core’s shared negotiation engine. Their published 1.0.0 guides describe their own qualified versions; this application candidate does not qualify every extension combination. [Documents](https://mantajs.com/docs/medusa-plugins/documents/) is a separate generic Medusa plugin for PDF, Excel and CSV. Its installation, file access and operational contracts remain in its own documentation; the future @mantajs/documents npm package is not published.

<a id="reference"></a>
## Use the public contracts

For an existing Medusa application, follow [published Core installation](../core/installation.md) and [Dashboard installation](../dashboard/installation.md). Then use the [Core API](../core/api.md), [data model](../core/data-model.md) and [extension reference](../core/extending.md). Check [version compatibility](../compatibility.md) before composing packages. Read the [current GitHub sources](https://github.com/manta-js/mantajs) and [documentation sources](https://github.com/manta-js/mantajs/tree/main/docs). Candidate source availability, npm distribution and the deployed website are distinct states.

