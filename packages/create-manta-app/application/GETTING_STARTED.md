# Your first Manta B2B shop

The creator prepares the same Manta application in two modes: **B2B** (company purchasing only), or **B2B + B2C** (`mixed`, personal and company purchasing). Core and Dashboard are included; the selected Manta or Forge storefront is connected when requested. Your technical choice of PostgreSQL does not change the commerce experience.

Company cart actions require native Redis workflow and lock providers. Docker mode supplies a dedicated Redis; local/external PostgreSQL users must configure `REDIS_URL` or pass `--redis-url`. Without Redis, discovery can start but the durable cart boundary refuses writes.

## Open your shop

After the creator finishes, use:

- Storefront: <http://localhost:8000>
- Merchant Admin: <http://localhost:9000/app>

Open the current private access URL in `apps/backend/.starter/admin-access.json`. If `kind` is `invite`, use its native invitation to choose your merchant password; if `kind` is `login`, sign in to the existing native account. The invitation applies to your configured email, with no shared administrator password.

If you stopped the application, run `npm run dev` from the generated project. `Ctrl+C` stops both applications. Local infrastructure started with Docker remains available; stop it with `docker compose stop` to preserve its data.

## Explore the prepared data

The selected Manta or Forge catalog seed adds its products with variants, imagery and euro prices. The Manta Store, Manta Storefront sales channel, Europe region, currency and publishable API key are connected to the storefront automatically. Do not copy IDs manually.

In the Admin, inspect Products and Settings, then the Manta company area. The demo includes **Northstar Sports** and **Summit Outdoor**, with synthetic buyer examples that let you distinguish company purchasing, a personal account and a revoked membership. The names and email addresses are demonstration data. Fresh random credentials are kept privately in `apps/backend/.starter/demo-credentials.json`; accounts marked unavailable must not be used as if a password had been created.

For a first company purchase, sign in as an active demo buyer, open the company workspace, select a product and add a variant to the company cart. Confirm billing and shipping details, choose a shipping method and select the system test payment. No card is charged. Confirm once, then compare the order number, company and total in the storefront and Dashboard. If confirmation is interrupted, check the order history before retrying.

Merchant review is the default for new company applications. Approve an application in Admin to grant access. To try shared purchasing, invite a colleague to the company, then accept the invitation using a second account in another browser profile. Open the same company cart and finish the purchase as that colleague. For local testing, share the private invitation link directly with the intended recipient. Email delivery requires separate configuration.

## Develop your application

- `apps/backend`: Medusa application, Manta Core and Dashboard configuration, workflows and the Manta seed.
- `apps/storefront`: the selected Manta or Forge storefront.
- `scripts/setup.mjs`: migrations, guarded seed, merchant invitation and storefront environment.
- `manta.project.json`: the selected Manta mode and merchant email.

Keep private environment and `.starter` files out of Git. The seed can be replayed with `npm run setup`; it preserves existing application data, existing invitation and storefront environment. It refuses production mode. Use only a database dedicated to this local discovery application.

The development Compose file provides PostgreSQL and Redis. These are native Medusa infrastructure providers: Redis handles shared caching, auth cache, events, locks and workflows when `REDIS_URL` is configured. Without Redis, Medusa's development defaults permit discovery but do not satisfy the durable Company cart boundary. This Compose file does not package the backend or storefront as production containers.
