# Manta backend and merchant Admin

Medusa2.23.1 with candidate Manta Core1.2.0 and Dashboard1.0.6. Both B2B and mixed modes include the Manta packages. Start setup and development from the application root; see [Your first Manta B2B shop](../../GETTING_STARTED.md).

The backend `.env` is private and authoritative. It contains the selected commerce mode, the dedicated PostgreSQL connection and unique application secrets. When `REDIS_URL` is provided, native Medusa cache/caching, event bus, locking and workflow providers use Redis. Without it, local single-process development uses Medusa's default providers; the updated storefront Cart additions require Redis and will refuse that in-memory configuration.

The updated Cart intent API requires those native Redis workflow/locking providers. `POST /store/carts/:id/line-item-intents` accepts `{intent_id,items:[{variant_id,quantity}]}` when no Core module is enabled. Company Carts use the new Core Company-scoped endpoint. A stable UUID represents one explicit add gesture; identical transport retries keep it. A 200 reply confirms only `status:"completed"` with the exact intent/Cart IDs; 202 `pending` confirms nothing. Input conflicts return 409 and unsupported/in-memory durable configurations return 503. The configured replay retention is 24 hours. Never fall back to a legacy addition after a missing new endpoint. Existing non-intent routes retain their previous behavior.

En cas de réponse perdue, conserver le même UUID d'intention et la référence signée du panier. Le nouveau parcours exige les providers natifs Redis ; une configuration en mémoire est refusée, sans modifier les anciennes routes. Un résultat `pending` ne confirme aucun ajout. Les droits Company restent contrôlés par Core et l'endpoint personnel refuse un panier Company. Aucun provider de paiement ni profil Customer n'est modifié par ce mécanisme.

The Manta seed prepares catalog data, Europe region/currencies/channel, demonstration shipping/payment and synthetic company/buyer fixtures. The starter owns its demo fixtures and refuses conflicting existing identities. Newly initialized demo shops use Manta Store and Manta Storefront labels; existing application data is preserved at replay.

Generated merchant invitation, buyer credentials and resource manifests live under `.starter/` and must remain ignored. Local system payment and manual shipping are demonstration providers; configure your intended providers separately for a deployed shop.

## Commerce extensions

Generated all-composition applications include Quotation, Sales Proposals, Purchase Rules, Company Credit, Bank Transfer, Lists, Approvals and Sales Representative. Core-only generation is available with `--composition core`; commerce mode remains B2B or mixed. Explicit backend `MANTA_PURCHASE_RULES`, `MANTA_COMPANY_CREDIT`, `MANTA_BANK_TRANSFER`, `MANTA_LISTS`, `MANTA_APPROVALS` and `MANTA_SALES_REPRESENTATIVE` flags control registration. Purchase auto-registers its validator; Bank/Credit lifecycle objects are registered once in Core options.

Configure Bank receiving instructions in native Admin and enable its provider for the target region before offering it. No fictitious instructions or balances are supplied. Keep the generated dedicated BANK_TRANSFER_CONTEXT_SECRET private and separate from JWT. Provider setup and actual loaded capabilities govern availability; historical records remain readable after feature deactivation. Run the normal Medusa db:migrate setup after adding/removing modules on owned disposable data first.
