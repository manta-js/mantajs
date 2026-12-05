# Notifications transactionnelles d’une offre publiée

Publier rend une offre disponible dans le portail. L’envoi transactionnel est une action distincte, transportée par Notification Medusa et configurée par l’application ; sa mise en file ne prouve pas la réception d’un email. Cette page décrit `b2b_offer_delivery`, pas le moteur de génération de fichiers. Les PDF/XLSX serveur de l’offre utilisent le plugin Documents optionnel et la révision publiée figée ([contrat des documents](documents.md)). Ils sont conservés via File Medusa puis téléchargés par une route autorisée ; aucun attachement email n’est imposé.

Le module `b2b_offer_delivery`, exporté par `@mantajs/core/modules/b2b-offer-delivery`, est désactivé par défaut. Core découvre déjà ce module. Pour activer cette capacité, configurer cette même identité de module avec les options explicites `{ email: { enabled: true, template: "your-offer-template" } }`, migrer sa table, puis configurer séparément un provider email du [module Notification natif Medusa](https://docs.medusajs.com/resources/architectural-modules/notification). Le moteur n'importe aucun provider externe. Ne pas créer de seconde instance du module ni conserver le plugin de moteur séparé. Une configuration absente refuse la demande ; un provider absent produit un échec enregistré sans invalider la publication commerciale. Le provider local de développement simule l'envoi ; son succès n'atteste aucun email réel.

L'Admin authentifié appelle `POST /admin/b2b/companies/:company_id/propositions/:proposition_id/delivery-requests` avec `Idempotency-Key` de 16 à 128 caractères et exactement `{ "revision": 2, "channel": "email" }`. Le destinataire ne peut pas être fourni par le client. La première réponse est `202`, le rejeu identique `200`. `GET` sur le même chemin retourne `{ delivery_requests: [...] }`, au plus 100 entrées. Les alias `quotes/:quote_id` ont le même contrat. Ces routes ne sont pas exposées au Store.

Le job `process-offer-deliveries` traite au plus 25 demandes par passage. Il revalide sous verrou financier la publication, sa révision, son expiration, la Company active, l’accès du Buyer lorsqu’un Customer est rattaché, et le contact de la transaction native. L'adresse du snapshot publié doit correspondre au contact actuel de la transaction. Le template reçoit uniquement `company_id`, `proposition_id` et `revision` ; son intégrateur construit le lien client depuis son propre domaine de confiance.

Les états sont `pending`, `submitted`, `failed`, `superseded`, `requires_review`. `submitted` indique que le provider a accepté la notification, jamais sa livraison ni sa lecture. Une nouvelle révision ou un accès révoqué empêche l'envoi en attente. Aucun état ne modifie le stage commercial.

Avant l'appel natif, la demande passe durablement en `requires_review`. Une interruption ou un résultat inconnu ne déclenche aucun nouvel envoi automatique. Un reçu natif `success` permet de récupérer `submitted` sans renvoyer ; `failure` reste un échec, un reçu en attente reste à revoir. La recette historique Medusa 2.22.5 a observé une reprise de reçu en échec sans mise à jour de son identifiant enregistré. Ce constat ne qualifie pas le comportement interne du provider natif 2.23.1 ; dans cette édition aussi, aucune reprise native de notification n’est utilisée comme garantie d’idempotence. Examiner les reçus natifs et le provider avant de décider humainement une nouvelle demande. Ne pas purger les clés d'idempotence pendant la période de reprise.

Les erreurs persistées sont des codes stables, sans exception brute de provider. Les reçus et détails natifs restent dans l'Admin protégé. Qualifier le provider avec des destinataires synthétiques avant toute utilisation réelle ; les tests unitaires n'envoient aucun email réel.

Sans Customer rattaché (préparation marchande), aucun Buyer fictif n’est créé : la Company active et le contact transactionnel publié servent au contrôle. La vue d’impression héritée utilise également le snapshot publié ; l’export PDF éventuel de la boîte d’impression appartient au navigateur, sans stockage File ni reçu de génération. Pour un document serveur conservé et téléchargeable, utiliser les routes Documents. Aucune des deux actions ne marque un email comme envoyé. Le dashboard B2B optionnel place les tables sous Orders. Les facades Quotation et Sales Proposals exposent leurs routes dédiées dans l’Admin natif ; le moteur partagé n’ajoute aucun menu de négociation en double.


## Shared branding and built-in transactional templates

The Notification provider remains responsible for transport. Configure its template ID as before, or add `email.render` to the offer-delivery module options to supply native Notification `content` (`subject`, `html`, `text`). This is trusted application configuration, never an Admin/Store request field. The provider must consume `content`; providers that only use their remote template need the corresponding remote template instead.

```ts
import { renderCommercialEmail } from "@mantajs/core/negotiation/lib/transactional-templates";

const offerDeliveryOptions = {
  email: {
    enabled: true as const,
    template: "manta-offer-published",
    render: ({ company_id, proposition_id, revision }: {
      company_id: string; proposition_id: string; revision: number;
    }) => renderCommercialEmail({
      event: "offer.published",
      locale: "fr",
      brand: { name: "Example Store", contact_email: "sales@example.invalid" },
      offer: {
        reference: `${proposition_id} / ${revision}`,
        company_name: company_id,
        action_url: `https://shop.example.invalid/companies/${encodeURIComponent(company_id)}/offers/${encodeURIComponent(proposition_id)}`,
      },
    }),
  },
};
// Configure the existing b2b_offer_delivery module from
// @mantajs/core/modules/b2b-offer-delivery with offerDeliveryOptions.
// Keep one module instance and configure your Notification provider separately.
```

Adapt the portal route to your storefront and resolve a display name in trusted application code if needed. The same renderer supports `quotation.requested`, `offer.accepted`, and `negotiation.closed`, in French or English. Those events are templates available to your integrations; they are not automatically sent by this plugin. Their callers must authorize recipients and use an appropriate durable idempotency key. Avoid sending unpublished draft data or merchant-private notes.

The renderer escapes supplied text and rejects multiline subjects and unsafe action URLs. The delivery service validates the resulting content and renders before the durable external-send boundary. A rendering error produces `failed` with `offer_delivery_template_failed`, with no provider call and no raw exception persisted. `email.render` can return a Promise. Its frozen argument contains only server-derived Company/proposition IDs and the published revision; it cannot change the recipient, template ID, or native idempotency key.
