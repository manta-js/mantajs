# Domaine de négociation — Core 1.0.3

Le moteur backend est embarqué dans Core ; les usages visibles sont fournis par Quotation et Sales Proposals. Les paragraphes ci-dessous décrivent le modèle commercial actuel, conservé dans cette édition. Il ne s'agit pas d'une machine à états arbitraire.

Le marchand prépare une offre sur un draft Order Medusa lié à une Proposition du module. Le client d'une Company peut demander un devis, échanger, refuser ou accepter une offre publiée. Les calculs, produits, taxes, stock et paiements reposent sur Medusa et les providers de l'application.

La façade Quotation reçoit la demande de devis depuis un panier Company et fige la révision commerciale demandée. Les routes historiques du moteur et le transfert panier gardent leurs contrats propres ; consulter [API](api.md) avant de choisir une route. Leur présence ne prouve pas un parcours storefront qualifié sur ce candidat.

Le draft privé marchand est invisible au Store. La publication le rend accessible sans le convertir. Une nouvelle révision remet le statut de travail à `draft`, tout en conservant le stage `negotiation`. Le client consulte le snapshot publié précédent ; il doit attendre la republication pour accepter. La préparation privée reste dans Draft orders et les négociations engagées dans Sales proposals ou Quote requests.

La publication ne déclenche aucun courriel implicite. L’envoi explicite facultatif passe par le module de livraison et Notification natif ; voir [livraison](delivery.md). Les relances de suivi restent des faits/outbox sans dispatcher automatique. Aucun CRM complet n'est fourni. Une acceptation ne signifie pas que le paiement est reçu. Voir [confirmation et limites](reference.md#commercial-writes-and-confirmation-commit).

## Shared engine and separate business plugins

Install Quotation for customer-initiated requests and Sales Proposals for merchant-initiated publication. Both use this one engine and preserve a single dossier when the merchant responds to a customer quotation. Core alone includes the shared engine without exposing negotiation menus or enabling initiation; a custom backend capability may enable an origin without a facade. Company carts and private native drafts belong to Core. Facade installation changes availability, not existing row origins or historical statuses.
