# Your first Manta B2B shop

The creator prepares the same Manta application in two modes: **B2B** (company purchasing only), or **B2B + B2C** (`mixed`, personal and company purchasing). Core and Dashboard are included; the selected Manta or Forge storefront is connected when requested. The default composition also installs the optional suite plugins. Your technical choice of PostgreSQL does not change the commerce experience.

## Open your shop

After the creator finishes, use:

- Storefront: <http://localhost:8000>
- Merchant Admin: <http://localhost:9000/app>

Open the private invitation URL in `apps/backend/.starter/admin-invitation.txt` to choose your merchant password. The invitation belongs to the email you provided to the creator. It is not a shared demo administrator password.

If you stopped the application, run `npm run dev` from the generated project. `Ctrl+C` stops both applications. Local infrastructure started with Docker remains available; stop it with `docker compose stop` to preserve its data.

## Explore the prepared data

The Manta seed adds four Manta apparel products with variants, imagery and euro prices. The Manta Store, Manta Storefront sales channel, Europe region, currency and publishable API key are connected to the storefront automatically. Do not copy IDs manually.

In the Admin, inspect Products and Settings, then the Manta company area. The demo includes **Atelier Rivage** and **Maison Serein**, with synthetic buyer examples that let you distinguish company purchasing, a personal account and a revoked membership. The names and email addresses are demonstration data. Fresh random credentials are kept privately in `apps/backend/.starter/demo-credentials.json`; accounts marked unavailable must not be used as if a password had been created.

For a first company purchase, use an active demo buyer, open its company workspace, select a Manta product and follow the storefront checkout. In mixed mode, compare this with the personal shopping context. Then inspect the result in the merchant Admin. The demonstration payment option is local; no real charge is made by the seed. This is the intended introductory exercise, not evidence that every checkout path has been replayed for your installation.

New company admission uses merchant review by default. When trying your own company registration, visit the merchant Admin to review the request before expecting an active company workspace. The full composition includes the optional commerce plugins. Their persisted settings, payment providers and business policies still require explicit configuration; installation alone never grants purchase authority or credit.

## Develop your application

- `apps/backend`: Medusa application, Manta Core and Dashboard configuration, workflows and the Manta seed.
- `apps/storefront`: the selected Manta or Forge storefront.
- `scripts/setup.mjs`: migrations, guarded seed, merchant invitation and storefront environment.
- `manta.project.json`: the selected Manta mode and merchant email.

Keep private environment and `.starter` files out of Git. The seed can be replayed with `npm run setup`; it preserves existing application data, existing invitation and storefront environment. It refuses production mode. Use only a database dedicated to this local discovery application.

The development Compose file provides PostgreSQL and Redis. These are native Medusa infrastructure providers: Redis handles shared caching, auth cache, events, locks and workflows when `REDIS_URL` is configured. Without Redis, the local single-process application uses Medusa's development defaults. This Compose file does not package the backend or storefront as production containers.

## Commerce extensions

Generated all-composition applications include Quotation, Sales Proposals, Purchase Rules, Company Credit and Bank Transfer. Core-only generation is available with `--composition core`; commerce mode remains B2B or mixed. Explicit backend `MANTA_PURCHASE_RULES`, `MANTA_COMPANY_CREDIT` and `MANTA_BANK_TRANSFER` flags control registration. Purchase auto-registers its validator; Bank/Credit lifecycle objects are registered once in Core options.

Configure Bank receiving instructions in native Admin and enable its provider for the target region before offering it. No fictitious instructions or balances are supplied. Keep the generated dedicated BANK_TRANSFER_CONTEXT_SECRET private and separate from JWT. Provider setup and actual loaded capabilities govern availability; historical records remain readable after feature deactivation. Run the normal Medusa db:migrate setup after adding/removing modules on owned disposable data first.
