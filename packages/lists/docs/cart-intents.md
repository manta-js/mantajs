# Add a list to a Cart once per gesture

Use `POST /store/lists/:id/cart-intents?context=personal` or `POST /store/b2b/companies/:company_id/lists/:id/cart-intents` with `{ "intent_id": "9ef815d4-0b4d-40e6-a3dd-205ba2bac643", "cart_id": "cart_example", "item_ids": ["item_example"] }`. Omit `item_ids` for the whole list. Published templates use the same paths in the selected destination context.

Create a random UUID before the first fetch of an explicit add gesture. Transport retries keep it. A new intentional addition uses a new UUID and remains additive. This endpoint exists separately from legacy `/cart`: never fall back to `/cart` on 404 or another failure. An older backend must refuse before any write.

The server binds the UUID to the current Customer, personal/Company scope, native Cart, list ID, normalized selection and currently resolved variant quantities. It supplies no saved price or stock reservation. A changed list/selection/actor/Cart cannot reinterpret an unknown gesture; a mismatch is 409. Current settings, source access, Company membership and destination permissions are rechecked before a cached reply and under the native Cart lock before a new write. The child workflows retain native pricing, stock and purchase rules.

A 200 response contains `{intent_id,status:"completed",cart}`. A 202 response contains only `{intent_id,status:"pending"}`: it is not success and does not promise a live worker. Keep the same intent and reconcile the actual Cart; do not generate a fresh UUID merely because the outcome is unknown. A stored non-done execution is never rerun by this API. A 409 reports a binding conflict or failed operation; 503 reports missing durable configuration/binding.

The application needs the effective native Redis workflow engine and an explicitly default native Redis locking provider configured through the public ConfigModule, in addition to the Lists/Core prerequisites. In-memory or unknown providers fail closed. The stored workflow has retention86400 seconds (24h), not indefinite deduplication: after native cleanup a key can execute anew. Do not retain automatic unresolved retries beyond that window. Generic workflow run/continuation routes cannot invoke this wrapper.

The endpoint creates no Order, payment session or financial receipt. Legacy `/cart` remains a non-idempotent addition. Tests of service ports, native workflow primitives, full HTTP and connected storefront journeys are distinct qualification scopes.

## Français

Utiliser `/cart-intents` avec un UUID créé avant le premier envoi du geste. Garder cet UUID lors des reprises réseau ; un nouvel ajout volontaire reçoit un autre UUID. Ne jamais revenir automatiquement vers l’ancien `/cart`. Le serveur lie l’intention à l’acteur, au contexte, au panier réel, à la liste, à la sélection et aux quantités résolues. Les prix et le stock restent évalués au moment de l’écriture native.

`200 completed` inclut le panier ; `202 pending` ne confirme aucun ajout et ne promet pas un traitement encore actif. Conserver l’intention et rapprocher l’état réel du panier avant un nouveau geste. Une exécution persistée non terminée n’est jamais relancée par cette API. Un changement du candidat provoque409 ; une configuration durable absente provoque503. Les droits et réglages actuels sont revérifiés avant un rejeu et sous le verrou du panier avant une écriture. La fenêtre configurée de24h ne couvre pas un rejeu après nettoyage natif.
