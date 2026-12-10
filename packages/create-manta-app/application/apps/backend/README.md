# Manta backend and merchant Admin

Medusa2.23.1 with Manta Core1.1.0 and Dashboard1.0.5. Both B2B and mixed modes include the Manta packages. Start setup and development from the application root; see [Your first Manta B2B shop](../../GETTING_STARTED.md).

The backend `.env` is private and authoritative. It contains the selected commerce mode, the dedicated PostgreSQL connection and unique application secrets. When `REDIS_URL` is provided, native Medusa cache/caching, event bus, locking and workflow providers use Redis. Without it, local single-process development uses Medusa's default providers.

The Manta seed prepares catalog data, Europe region/currencies/channel, demonstration shipping/payment and synthetic company/buyer fixtures. The starter owns its demo fixtures and refuses conflicting existing identities. Newly initialized demo shops use Manta Store and Manta Storefront labels; existing application data is preserved at replay.

Generated merchant invitation, buyer credentials and resource manifests live under `.starter/` and must remain ignored. Local system payment and manual shipping are demonstration providers; configure your intended providers separately for a deployed shop.
