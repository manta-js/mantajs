# Manta backend and merchant Admin

Medusa2.23.1 with Manta Core1.1.0 and Dashboard1.0.5. Both B2B and mixed modes include the Manta packages. Start setup and development from the application root; see [Your first Manta B2B shop](../../GETTING_STARTED.md).

The backend `.env` is private and authoritative. It contains the selected commerce mode, the dedicated PostgreSQL connection and unique application secrets. When `REDIS_URL` is provided, native Medusa cache/caching, event bus, locking and workflow providers use Redis. Without it, local single-process development uses Medusa's default providers.

The Manta seed prepares catalog data, Europe region/currencies/channel, demonstration shipping/payment and synthetic company/buyer fixtures. The starter owns its demo fixtures and refuses conflicting existing identities. Newly initialized demo shops use Manta Store and Manta Storefront labels; existing application data is preserved at replay.

Generated merchant invitation, buyer credentials and resource manifests live under `.starter/` and must remain ignored. Local system payment and manual shipping are demonstration providers; configure your intended providers separately for a deployed shop.

## Commerce extensions

Generated all-composition applications include Quotation, Sales Proposals, Purchase Rules, Company Credit and Bank Transfer. Core-only generation is available with `--composition core`; commerce mode remains B2B or mixed. Explicit backend `MANTA_PURCHASE_RULES`, `MANTA_COMPANY_CREDIT` and `MANTA_BANK_TRANSFER` flags control registration. Purchase auto-registers its validator; Bank/Credit lifecycle objects are registered once in Core options.

Configure Bank receiving instructions in native Admin and enable its provider for the target region before offering it. No fictitious instructions or balances are supplied. Keep the generated dedicated BANK_TRANSFER_CONTEXT_SECRET private and separate from JWT. Provider setup and actual loaded capabilities govern availability; historical records remain readable after feature deactivation. Run the normal Medusa db:migrate setup after adding/removing modules on owned disposable data first.
