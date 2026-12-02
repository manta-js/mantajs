# Extending Manta Core without touching it

This consumer adds to Core 0.2.0 three things, using only `@mantajs/core/extensions` (types) and `@medusajs/framework`:

- **Refusal rule** `acme.credit-limit` (`src/extensions/credit-limit.ts`): it refuses a Company purchase above the Company's limit. This applies at checkout under the Core lock, and to backend Order/Draft creation. It can only refuse; it never grants.
- **Commercial attribute** `acme.customer-tier` (`src/extensions/customer-tier.ts`): it adds `acme_tier` to the price **and** promotion contexts of Company carts, Orders and Drafts. A personal (B2C) cart never receives it. The extension also refuses self-service registrations in one currency.
- **Idempotent subscriber** (`src/subscribers/b2b-crm-sync.ts`): it handles `b2b.company.status_changed`, `b2b.buyer.granted` and `b2b.buyer.revoked`. It records completion only after the CRM confirms the effect. Retries and concurrent deliveries use the same external idempotency key (`event_id`).

Both extensions register together in `src/b2b-extensions.ts`, in a deterministic order (`order`, then `id`):

```ts
// medusa-config.ts
import { b2bExtensions } from "./src/b2b-extensions";
plugins: [{ resolve: "@mantajs/core", options: { extensions: b2bExtensions } }];
```

Copy `src/` into the Medusa application. The subscriber is a regular Medusa subscriber file under `src/subscribers`. Use `acme_tier` in a price list or promotion rule like any other context attribute.

No native hook is taken. The Core hooks `validateCompanyCheckout`, `validateCompanyOrder`, `validateCompanyDraft`, `validateCompanyRegistration` and `validateCompanyBuyerGrant` stay free for the final application. Each accepts only one handler and receives only a frozen snapshot (`{ purchase }`, `{ registration }` or `{ grant }`), never the workflow input; the registry is the composable path. A registry extension may also implement `validateBuyerGrant` to refuse a Buyer activation made through the Admin buyers route.

Limits:

- Business events are emitted after the commit of the transaction opened by the Core business method, at least once, with no outbox. A backend caller that passes its own `transactionManager` gets them when the method returns, before its own commit. The demo `memoryProcessedEvents` store is per process; production needs a durable completed-event table keyed by `event_id`, and provider-side idempotency for the external effect.
- Direct backend calls to Core's generated CRUD methods (`updateCompanies`, `createBuyers`, …) are privileged. They bypass the business methods and emit no `b2b.*` business event. Backend `createCompanyOrderWorkflow` callers are trusted for the actor they declare.
- The credit rule is an illustration, not a complete credit-control module. Without a computed total it only sums known line prices (shipping, taxes and later adjustments are absent); if prices are unknown it performs no amount check. Core does not supply a credit check in its place. A consuming application must choose its refusal/preview policy and cover its Draft conversion and other purchase routes explicitly.

`packages/b2b-core/tests/extension-example.test.ts` runs these files against the real Core registry. It is not an HTTP/database proof; run integration tests in the consuming application.

### Reprise du subscriber

Le stockage local marque un événement terminé **après** confirmation de l'effet externe. Si le processus s'arrête après l'envoi mais avant ce marquage, ou si deux livraisons se croisent, le client externe peut être appelé plusieurs fois avec le même `event_id` : le fournisseur doit accepter cette clé d'idempotence. Une simple table locale ne garantit pas un effet externe exactement une fois. Un échec de persistance du marquage reste un échec à rejouer. Une version de schéma inconnue est une erreur visible à traiter/quarantainer, jamais un doublon silencieux. Le stockage mémoire sert seulement à l'exemple, pas à la production.
