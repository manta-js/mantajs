# Your Manta application

This generated application contains your Manta B2B shop: an optional Manta storefront, merchant Admin and a Medusa backend already configured with Manta Core and Dashboard.

With a storefront installed, read [Your first Manta B2B shop](GETTING_STARTED.md) to create the merchant account, explore the prepared data and try a company purchase. For backend/Admin only, open the private invitation below and manage the prepared catalog and companies from the merchant Admin; connect your own storefront or API client for a buyer journey.

## Start and resume

```sh
npm run setup
npm run dev
```

The creator normally runs these steps for you. Setup uses the private configuration in `apps/backend/.env`, migrates the dedicated database, adds the guarded Manta demonstration seed, prepares the merchant invitation and connects the storefront to its real resource IDs. It refuses production mode. Replaying setup preserves the invitation and existing storefront environment.

- Storefront: <http://localhost:8000>
- Merchant Admin: <http://localhost:9000/app>
- Invitation URL: `apps/backend/.starter/admin-invitation.txt`

Your selected mode is `b2b` (company purchasing only) or `mixed` (B2B + B2C), recorded in `manta.project.json` and backend configuration. Core and Dashboard are included in both modes. The creator asks whether to install the Manta storefront; Carbon remains its design and code provenance. With `--no-storefront`, only `apps/backend` is generated and setup/dev/build operate without a frontend. Profile changes require a deliberately configured installation; no browser switch changes server permissions. This creator does not offer a B2C-only mode.

## Application structure

`apps/backend` provides the API and merchant Admin. `apps/storefront` provides Carbon. Root `scripts` orchestrates setup and local development. The optional `compose.yaml` starts PostgreSQL and Redis for development; the applications themselves run with Node. The Manta creator supplies the exact local candidate packages and matching dependency lock.

Ctrl+C stops the applications. To stop Docker infrastructure and keep its data, run `docker compose stop`. Existing infrastructure and databases must be dedicated to this project before applying a demonstration seed.

The selected composition can include Quotation, Sales Proposals, Purchase Rules, Company Credit and Bank Transfer. Core-only generation omits these extensions. Generic roles and financial approvals are outside this launch composition. Media/payment/email production providers and deployment recipes are separate configuration steps.

## Medusa Cloud preparation

Use Node 24.x. Configure the backend project directory as `apps/backend`; when present, configure the separate storefront project as `apps/storefront`. Cloud builds each package separately, so a root build is only a local convenience. Backend start is `npm run start`; it launches the built `.medusa/server` application. Backend runtime assets must stay under `apps/backend` so Medusa can copy them into the server build. Configure dedicated PostgreSQL/Redis, CORS, secrets, and public URLs using Cloud environment variables; local `.env` and Compose are not deployment configuration. Do not run this demonstration setup in production.

This unpublished preview uses Core/Dashboard tarballs in root `vendor/` with relative workspace dependencies. Their inclusion through Cloud's dependency pruning and backend build has **not** been qualified. A Cloud deployment needs an approved package distribution (or a validated build that preserves those archives). No Cloud deployment has been executed or certified here.

This application is generated from backend and orchestration sources in `manta-js/mantajs`, combined with an independently versioned `manta-js/starter-manta` storefront when selected. The CLI bundle provenance records both source revisions. The storefront source remains private while its publication license is reserved.

## Commerce extensions

Generated all-composition applications include Quotation, Sales Proposals, Purchase Rules, Company Credit and Bank Transfer. Core-only generation is available with `--composition core`; commerce mode remains B2B or mixed. Explicit backend `MANTA_PURCHASE_RULES`, `MANTA_COMPANY_CREDIT` and `MANTA_BANK_TRANSFER` flags control registration. Purchase auto-registers its validator; Bank/Credit lifecycle objects are registered once in Core options.

Configure Bank receiving instructions in native Admin and enable its provider for the target region before offering it. No fictitious instructions or balances are supplied. Keep the generated dedicated BANK_TRANSFER_CONTEXT_SECRET private and separate from JWT. Provider setup and actual loaded capabilities govern availability; historical records remain readable after feature deactivation. Run the normal Medusa db:migrate setup after adding/removing modules on owned disposable data first.
