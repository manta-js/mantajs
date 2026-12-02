# Recettes reproductibles

[Référence](index.md) · [API](api.md) · [Compatibilité](compatibility.md)

Ces recettes décrivent le résultat attendu pour votre installation. La [baseline vérifiée](verification.md) conserve les résultats déjà obtenus et leurs limites ; ils ne se transfèrent pas automatiquement à une nouvelle configuration. Utiliser une application isolée et des données synthétiques ; enregistrer versions, archive, configuration, assertions et résultats. Après modifications de contrat ou de provider, les preuves concernées sont à renouveler.

## Préparer l'application

Installer selon [installation](installation.md). Préparer une région EUR, un canal et une clé publiable limitée à ce canal, une variante publiée avec prix/stock, une option de livraison et le provider de paiement de test. Créer Alice, Karim et Bob (Customer natifs), un marchand User et deux Companies A/B avec facturation/téléphone. Donner A à Alice/Karim et B à Alice ; Bob n'appartient à aucune. Les tokens sont obtenus via l'authentification native et restent dans l'environnement local.

Conserver les IDs et la quantité de stock initiale. Définir les prix/taxes attendus dans les fixtures avant l'appel, pas à partir du total retourné. Aucun vrai PSP, destinataire d'e-mail ou donnée client n'est nécessaire. Le démarrage du backend, des workers, des providers et du navigateur doit utiliser le même périmètre isolé.

## Première ouverture et checkout Store

Exemple JavaScript Node avec token Customer Alice et clé publiable. Remplacer les variables d'environnement par les ressources de l'application. `PAYMENT_PROVIDER_ID` doit désigner le provider de test configuré ; le code ne doit jamais servir à réaliser un encaissement réel.

```js
const base = process.env.MEDUSA_BACKEND_URL;
const customerToken = process.env.MEDUSA_CUSTOMER_TOKEN;
const key = process.env.MEDUSA_PUBLISHABLE_KEY;
const region = process.env.REGION_ID;
const channel = process.env.SALES_CHANNEL_ID;
const variant = process.env.VARIANT_ID;
const provider = process.env.PAYMENT_PROVIDER_ID;
if ([base, customerToken, key, region, channel, variant, provider].some((v) => !v)) {
  throw new Error("Set the application URL, credentials, resource IDs and test provider");
}
async function store(path, data) {
  const response = await fetch(`${base}${path}`, {
    method: data === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      "x-publishable-api-key": key,
      Authorization: `Bearer ${customerToken}`,
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(payload));
  return payload;
}
const { company } = await store("/store/b2b/me/companies", {
  name: "Atelier Exemple", currency_code: "eur",
  billing_address: {
    first_name: "Alice", last_name: "Exemple", address_1: "10 rue Exemple",
    city: "Lyon", postal_code: "69001", country_code: "fr", phone: "+33000000000",
  },
});
const c = `/store/b2b/companies/${company.id}`;
await store(`${c}/products?region_id=${encodeURIComponent(region)}&sales_channel_id=${encodeURIComponent(channel)}&limit=20&offset=0`);
const { cart } = await store(`${c}/carts`, {
  region_id: region, sales_channel_id: channel,
  email: "reception@example.test", shipping_address: { phone: "+33000000000" },
});
const p = `${c}/carts/${cart.id}`;
await store(`${p}/line-items`, { variant_id: variant, quantity: 1 });
const { shipping_options } = await store(`${p}/shipping-options`);
if (!shipping_options.length) throw new Error("Prepare an eligible shipping option");
await store(`${p}/shipping-methods`, { option_id: shipping_options[0].id });
await store(`${p}/payment-sessions`, { provider_id: provider });
const { order } = await store(`${p}/complete`, {});
console.log({ company_id: company.id, cart_id: cart.id, order_id: order.id });
```

Vérifier ensuite `GET C/orders/:order_id` : Company attendue, contact explicite, variante/quantité, devise, prix/remise/taxe/livraison natifs, réservations et acteur de placement. Cette ouverture Company ne donne aucune remise professionnelle. Vérifier aussi qu'un appel natif personnel ne récupère pas cette commande.

## Scénarios d'acceptation

| Cas | Actions et assertions |
| --- | --- |
| Personnel + A + B | Jouer le checkout invité/personnel via Store natif puis A et B via routes Company. Ouvrir deux onglets A/B ; chaque Cart/Order conserve son attribution, ses prix et son cache. L'historique personnel exclut A/B. |
| Panier partagé | Alice crée pour A ; Karim lit/modifie et finalise. CartContext garde Alice, acteur de placement = Karim, une seule Order/réservation et un snapshot cohérent. |
| Révocation | Révoquer Alice de B par Admin, conserver son token existant. Appels B refusés ; personnel et A continuent. Karim peut reprendre un panier A d'Alice si sa propre appartenance reste active. |
| Tiers et IDs croisés | Bob et un membre de B tentent adresse/panier/ligne/session/Order de A. Refus sans mutation persistante, y compris chemins natifs et exécution générique de workflows. |
| Contact | Créer un panier sans e-mail puis vérifier le refus de session/finalisation. Ajouter e-mail/téléphone explicitement et réussir. La reprise par un collègue ne remplace pas l'e-mail par celui de sa session. |
| Audiences | Un groupe Company cible une liste/promesse de remise native. Vérifier catalogue, ajout/changement quantité, livraison et Order. Retirer l'appartenance, refresh et contrôler les prochains montants ; les Orders passées restent fixes. |
| CustomerGroup personnel | Donner un avantage personnel à Alice. Il s'applique au B2C, jamais implicitement aux achats Company ; ajouter une remise Company sans affecter le B2C. Vérifier promotions automatiques et codes hors audience. |
| Création marchande | Jouer le README avec et sans Customer ; e-mail/téléphone explicites. Pas de Customer factice ; Company/acteur/origine et stock natif corrects. |
| Draft | Créer pour A sans contact complet, modifier lignes/livraison/promotions via cycle natif. Conversion B2B et native refusées tant que contact/Company/devise invalide. Compléter, convertir une seule Order et vérifier réservations ; prix négocié conservé. |
| Carnet | Créer/modifier une livraison, défaut unique, tentative d'adresse étrangère refusée, facturation singleton non supprimable ; deux écritures concurrentes ne créent pas deux défauts. |
| Admin | Créer/modifier Company, membres/groupes, prix/promotions, Draft/Order puis retour/remboursement natifs. Listes/export B2C et B2B ont le bon count et périmètre. Jouer états vide, chargement et erreur, clavier et tailles desktop/mobile pertinentes. |
| Reprise et concurrence | Perte de réponse checkout, retry, deux finalisations concurrentes, arrêt processus et reprise suivant le provider. Vérifier un seul effet métier, attribution/paiement/stock, comportement des événements et rattrapage. Un test local de verrou ne prouve pas le provider partagé. |

Un refus s'observe à la fois dans la réponse et dans l'absence de changement de stock, paiement, attribution et données étrangères. Une capture d'écran ne remplace pas la lecture des effets natifs.

## Compositions et nouveaux cas

La [grille des cinq usages](adoption.md) indique ce que chaque composition demande à Core, à l’application et aux add-ons. La [carte d’intégration](integration-recipes.md) donne les routes/helpers à utiliser.

La recette `company-shop` vise les comptes entreprise au tarif public. La recette `reseller-portal` ajoute une admission privée et une grille revendeur. `retail-reseller` éprouve Retail/pro sur un backend et les voies natives de contournement. `professional-supplier` compose conditions professionnelles et plugins annoncés. `complete-commerce` couvre la composition complète retenue. Le contrat et la version de chaque dépendance doivent accompagner le reçu ; voir [compatibilité](compatibility.md).

Un besoin mère-fille est **à cadrer**, pas supporté implicitement. Définir : comptes juridiquement distincts, accès du parent aux ressources des filiales, héritage/priorité des conditions, commandes consolidées ou séparées, révocation et historique. Même groupe commercial ne satisfait pas ces exigences. Les départements, budgets et approbations sont également des extensions à qualifier.

## Nettoyage

Consigner les ressources créées et arrêter les processus du test. Dans une application entièrement jetable, détruire uniquement sa base et son stockage après conservation des preuves expurgées. Sur une base de recette conservée, annuler/nettoyer via les workflows natifs et suivre les réservations/paiements ; ne pas supprimer directement Company ou Order pour masquer un échec. Les fixtures ne doivent pas envoyer d'e-mails ni toucher les providers réels.


## Panier partagé, préparation privée et packs natifs

Avec Alice et Karim membres actifs de A, Alice crée un panier puis Karim lit/modifie ce même ID par les routes Company. Révoquer Alice avec sa session encore ouverte : son prochain accès A échoue, celui de Karim reste autorisé. Le créateur historique reste Alice ; la finalisation par Karim enregistre Karim comme acteur de placement. Les contrôles de reprise, leases et empreinte serveur sont détaillés dans [extensions](extensions.md) : aucune metadata client ne prouve l’acteur courant et une modification de panier en cours de reprise peut provoquer checkout_cart_changed.

Pour préparer une vente, le marchand utilise le parcours Cart→Draft Core avant Sales Proposals. Choisir copy pour conserver le panier achetable, transfer pour un transfert terminal après commit. Répéter la même clé retrouve le même draft_order_id uniquement après un résultat `ready` intègre. Si l’Order existe mais le journal n’est pas `ready`, attendre un refus HTTP409, avec état de préparation `needs_recovery` sans finalisation automatique ; conserver gel et journal pour le rapprochement autorisé. Le draft est une Order native is_draft_order=true, privée ; sa préparation seule ne crée ni dossier de négociation, ni publication, ni email. Avec Sales Proposals installé, partager ce draft existant puis demander une révision et republier. Une acceptation périmée est refusée ; l’acceptation courante puis son rejeu conservent le même Order ID. Le contrat complet de publication/acceptation appartient au moteur commercial installé.

Un pack utilise les variantes et liens Inventory natifs, sans champ pack inventé dans Core. Préparer deux variantes commerciales distinctes vendant le même article : unité et pack de12. Configurer les inventory_items links natifs avec required_quantity1 pour l’unité et12 pour le pack, avec stock/location/canal compatibles et manage_inventory natif. Ajouter quantity2 du pack à un panier doit consommer/réserver24unités de cet inventory item, pas2. quantity sur la ligne commerciale et required_quantity du lien inventory sont deux quantités différentes. Vérifier la projection et les réservations natives à la finalisation plutôt que multiplier manuellement les prix dans Core. Prix, taxes et seuil minimum restent les montants commerciaux natifs de la variante vendue.

Réduire le stock sous le besoin du pack et vérifier le refus natif sans réservation en double. Tester aussi une variante liée à plusieurs inventory items : chaque lien a son propre required_quantity. Les composants de bundle, nomenclatures, éclatement de lignes ou prix calculés d’un kit ne sont pas ajoutés par ce contrat ; les configurer dans une extension qualifiée si le métier le demande.

## Prepare a private native draft

![A private Company draft in the native Medusa Admin](images/draft.png)

This screenshot comes from the Medusa 2.23.0 application with the suite installed from its candidate archives, using synthetic Company and Customer data. The native Draft Order page keeps line items, contact, addresses and shipping in the native editing flow. The Sales proposal widget is supplied by the optional Sales Proposals plugin; publishing is a separate action after preparation. The pictured draft still requires a shipping method before it can be shared. A draft remains private until it is made available.

## Refus et intégrité Cart→Draft

Créer un panier A avec un créateur actif puis tester un `customer_id` choisi actif de A, un Buyer de B et un créateur révoqué sans sélection. Attendus : choix autorisé conservé, tiers refusé, dernier cas sans Customer artificiel et contact du panier conservé. Changer le choix avec la même clé doit être refusé.

Après interruption suivant la création de l’Order mais avant `ready`, rejouer la même opération : attendre409 `needs_recovery`, sans compléter attribution/placement/promotions/gel par ce rejeu. Sur un `ready` intègre, le rejeu renvoie le même ID. Sur une copie jetable, altérer séparément attribution, placement ou gel terminal, ou retirer le reçu serveur v1 et vérifier le refus de succès. Après un succès complet, modifier/supprimer une promotion par son parcours natif légitime et vérifier que le rejeu reste autorisé. Vérifier aussi qu’un ancien `ready` sans reçu v1 refuse sans migration automatique. Ces recettes sont des exigences à exécuter sur l’archive finale ; elles ne valent pas reçus d’exécution.
