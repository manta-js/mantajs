# Référence HTTP B2B

[Référence](index.md) · [Contrats natifs délégués](native-api.md) · [Parcours complets](use-cases.md)

Cette page décrit les contrats Company. Les [méthodes et chemins inventoriés](routes.md) recensent tous les exports HTTP du plugin. Les endpoints délégués conservent les validations et réponses Medusa de la version épinglée, précisées dans [contrats natifs](native-api.md). Une route supplémentaire de votre application doit définir ses propres droits.

## Authentification, erreurs et concurrence

Store : `x-publishable-api-key` associé au canal + identité Customer par session ou `Authorization: Bearer <token>`. Le Customer vient de l'authentification, jamais d'un champ libre. Company doit être active et le Buyer courant actif. Un User marchand n'est pas un Buyer Store.

Admin : User natif par session ou bearer. Le middleware natif annonce aussi api-key, mais le contrôle Core exige actor_type=user : une clé secrète native reste refusée dans cette chaîne complète. Une clé publishable ne constitue jamais une identité marchande. Les contrôles natifs `authorize()` portent sur `b2b_company`, `b2b_company_group`, `order`, `price_list`, `promotion`, `customer`, et les opérations read/create/update/delete suivant la route. Le registre des ressources et leur migration font partie de l'intégration du candidat. L'application doit configurer son profil/licence RBAC ; la présence de ces appels ne certifie pas ce profil dans toute installation. Une simple propriété `policies` ne remplace pas `authorize()` natif. Les helpers globaux Core exigent un contexte RBAC non scoped ; aucune délégation Company scoped ni ACL déduite de User.metadata n’est fournie. SalesRepresentative n'est pas une ACL restrictive. Ne jamais exposer un token Admin au storefront.

Les réponses B2B sont privées et `Cache-Control: private, no-store`. Les erreurs utilisent l'enveloppe Medusa, généralement `{type,message}` : 400 (`invalid_data`) pour validation, devise/canal/adresse incohérents, 401 pour identité absente, 403 pour accès Company interdit, 404 pour ressource absente de l'entreprise ou objet natif inexistant. Ne pas supposer que tous les refus d'ID rendent le même statut. Les messages sont destinés au diagnostic, pas à un protocole client stable.

```json
{"type":"invalid_data","message":"A valid checkout email is required"}
```

Les schémas Core déclarés stricts refusent les champs inconnus. Les adaptateurs natifs appliquent leurs propres schémas. Un HTTP 200 ne remplace pas la vérification des effets. Les attachements et appartenances sont idempotents selon [extensions](extensions.md) ; une nouvelle création Company/panier/Order n'est pas garantie idempotente sur une clé client arbitraire. Ne pas relancer aveuglément un POST de création après perte de réponse : rechercher le résultat et rapprocher avant de recréer. Les verrous/compensations n'annulent pas atomiquement un paiement déjà engagé lors d'une révocation.

Gel d'achat : un panier B2B réservé par un module détenteur refuse les mutations acheteur avec 409 (`type:"conflict"`). Avec Medusa 2.23.1, le gestionnaire HTTP natif remplace le code par `invalid_state_error` et le message par son diagnostic générique de conflit. Les identifiants `cart_held` (gel en cours), `cart_transferred` (achat transféré, définitif), `cart_hold_released` (commit d'un gel libéré) et `cart_completed` (panier déjà commandé) ainsi que `cart_draft_needs_recovery` sont des diagnostics internes du service, pas des codes JSON HTTP garantis. Pour Cart→Draft, relire la préparation pour vérifier son état `needs_recovery`. Les lectures restent disponibles. Ne pas relancer la mutation en boucle : relire `b2b_purchase_state` du panier. Voir [sécurité](security.md#gel-dachat-et-ordre-des-verrous).

## Pagination et formats communs

`Page` désigne `limit` entier 1–100, défaut 20, et `offset` entier ≥0. Les réponses sont `{collection,count,limit,offset}`. Les listes Admin Company/adresses/buyers/représentants utilisent un défaut de 100. Les listes Orders Admin (`/admin/b2b/orders` et `.../companies/:company_id/orders`) suivent le défaut natif de 15 ; les listes Orders Store utilisent `Page` (20). Le GET d’export JSON paginé possède son propre défaut de 20, distinct du POST d’export CSV natif. Envoyer explicitement la taille. Les listes catalogue et Draft déléguées conservent leurs paramètres natifs : voir [contrats natifs](native-api.md).

`ID` = chaîne non vide, limite 100 lorsque le schéma Core l'impose. Les montants restent ceux du modèle natif et de sa devise ; ne pas imposer une conversion en centimes sur les réponses. Quantités acheteur/direct Admin Order : entiers 1–10 000.

`Address` Admin exige `label` (1–100), `address_1` (1–200), `city`, `postal_code` non vides et `country_code` deux lettres minuscules. `first_name`, `last_name`, `company` ont défaut `""` ; `address_2`, `province`, `phone` sont facultatifs/nullables. Pour une livraison Admin, ajouter `kind:"shipping"`. Facturation dédiée : `kind` omis, label défaut `Billing`. Le champ texte `company` n'est pas `company_id`.

`CheckoutAddress` est un objet partiel strict avec `first_name`, `last_name`, `company`, `address_1`, `address_2`, `city`, `postal_code`, `country_code`, `province`, `phone`. Au moins un champ ; champs principaux non vides lorsqu'ils sont fournis ; pays deux minuscules, téléphone trim 1–100. Aucun ID d'adresse ou marqueur d'attribution arbitraire. Cette modification est locale au panier, sans enregistrer une CompanyAddress.

## Store : compte et catalogue

Dans les tableaux, `C = /store/b2b/companies/:company_id`.

| Méthode / chemin | Entrée | Réponse / effet |
| --- | --- | --- |
| GET `/store/b2b/me/companies` | Page | `{companies,count,limit,offset}`, entreprises actives du Buyer actif. |
| POST `/store/b2b/me/companies` | `{name,currency_code,billing_address}` ci-dessous | 201 `{company}` ; création et rattachement du seul Customer courant dans la même transaction. |
| GET `C` | — | `{company}`. |
| GET `C/products` | Contexte catalogue + paramètres produits natifs | `{products,count,limit,offset}` et prix natifs. |
| GET `C/products/:product_id` | Contexte catalogue + `fields?` | `{product}`. |
| GET `C/product-variants` | Contexte catalogue + paramètres variantes natifs | `{variants,count,limit,offset}`. |
| GET `C/product-variants/:variant_id` | Contexte catalogue + `fields?` | `{variant}`. |

Ouverture Store : `name` trim 1–200, `currency_code` trois minuscules, `billing_address` strict avec `address_1` 1–200, `city` 1–100, `postal_code` 1–30, `country_code` deux minuscules ; noms facultatifs ≤100 (défaut vide), `address_2` ≤200, province ≤100, téléphone ≤50 facultatifs. Slug généré au serveur ; aucun `customer_id`, statut, groupe ou metadata accepté. L'ouverture n'accorde pas de tarif professionnel. Un portail sur admission doit interdire explicitement cette entrée si son contrat le demande.

Contexte catalogue : `region_id` obligatoire, devise égale à Company ; `sales_channel_id` doit être couvert par la clé. Il est déduit uniquement si la clé couvre un canal ; plusieurs canaux sans choix = 400. `cart_id?` doit appartenir à la même Company/région/canal. Les filtres/expansions natifs autorisés sont normalisés par Medusa ; les expansions commerciales interdites sont refusées par le garde. Le catalogue natif est conservé, pas une liste indépendante de produits B2B.

## Store : carnet partagé

| Méthode / chemin | Entrée | Réponse / effet |
| --- | --- | --- |
| GET `C/addresses` | Page, `kind?`, `city?`, `country_code?`, `postal_code?`, `q?` | `{addresses,count,limit,offset}` ; tri création ASC puis ID. |
| POST `C/addresses` | Adresse native + `kind?`, `label?` | 201 `{address,company}`. |
| GET `C/addresses/:address_id` | — | `{address}` de la Company. |
| POST `C/addresses/:address_id` | Champs d'adresse à modifier | `{address,company}`. |
| DELETE `C/addresses/:address_id` | — | `{id,object:"address",deleted:true,parent:company}` ; livraison supprimée logiquement. |

Les champs natifs d'adresse comprennent noms, `company`, lignes, ville, pays, code postal, province, téléphone, `address_name`, metadata, `is_default_billing` et `is_default_shipping`. `kind` est inféré de `is_default_billing` si absent ; label vient de `label`, `address_name`, puis `Billing/Shipping`. La projection ajoute `address_name=label` et les booléens de défaut. Ne pas changer le kind d'une adresse existante ni supprimer la facturation ; l'éditer directement. Le service protège facturation singleton et livraison par défaut unique sous verrou de Company. Tous les membres actifs peuvent modifier le carnet partagé dans la baseline.

## Store : panier, livraison et paiement

| Méthode / chemin | Corps / paramètres | Réponse / effet |
| --- | --- | --- |
| GET `C/carts` | Page, `completed=false/true/all` (défaut false) | `{carts,count,limit,offset}` ; partagé, tri création DESC puis ID. |
| POST `C/carts` | `{region_id,sales_channel_id,address_id?,email?,shipping_address?:CheckoutAddress}` | 201 `{cart}` ; attribution/Customer au serveur, adresses copiées. |
| GET `C/carts/:cart_id` | — | `{cart}` avec `cart.b2b_purchase_state` = `open`/`held`/`transferred` ; le détenteur n'est jamais exposé. |
| POST `C/carts/:cart_id` | `{address_id?,email?,shipping_address?}`, au moins un champ | `{cart}` avec `b2b_purchase_state` ; `email` valide, coordonnées transactionnelles. |
| POST `C/carts/:cart_id/line-items` | `{variant_id,quantity}` | `{cart}` ; calcul natif. |
| POST `C/carts/:cart_id/line-items/:line_id` | `{quantity}` | `{cart}` ; ligne doit appartenir au panier. |
| DELETE `C/carts/:cart_id/line-items/:line_id` | — | `{cart}`. |
| POST `C/carts/:cart_id/promotions` | `{promo_codes:string[],action?:"add"/"remove"/"replace"}` | `{cart,...résultat natif}` ; action add par défaut, ≤50 codes trim non vides. |
| GET `C/carts/:cart_id/shipping-options` | — | `{shipping_options}` natives avec prix. |
| POST `C/carts/:cart_id/shipping-options/:option_id/calculate` | `{data?:object,cart_id?:ID}` | `{shipping_option}` avec calculated_price ; option vérifiée disponible pour ce panier. |
| POST `C/shipping-options/:option_id/calculate` | `{cart_id,data?:object}` | Même réponse. |
| POST `C/carts/:cart_id/shipping-methods` | `{option_id}` | `{cart}` ; méthode native. |
| POST `C/carts/:cart_id/taxes` | `{}` | `{cart}` ; force calcul fiscal natif. |
| POST `C/carts/:cart_id/customer` | Contrat natif d'attachement, généralement `{}` | `{cart}` ; Customer courant reprend le contact natif, e-mail explicite du panier conservé, créateur historique inchangé. |
| POST `C/carts/:cart_id/payment-collections` | `{cart_id?:ID}` | `{payment_collection,cart}` ; crée si absente. |
| POST `C/payment-collections` | `{cart_id}` | Même réponse. |
| POST `C/carts/:cart_id/payment-sessions` | `{provider_id,data?:object}` | `{cart,payment_collection}` ; vérifie contact, refresh natif puis création de session. |
| POST `C/carts/:cart_id/payment-sessions/:session_id` | `{client_data:object}` | `{cart,payment_collection}` ; session contrôlée via le panier autorisé. |
| POST `C/carts/:cart_id/payment-collections/:payment_collection_id/payment-sessions/:session_id` | `{client_data:object}` | Même effet ; collection également contrôlée. |
| POST `C/carts/:cart_id/complete` | `{}` | `{order}` ; workflow persisté de finalisation et attribution. Un panier non complété dont une session autorisée est liée à un paiement annulé est refusé avec 400 ; renouveler les sessions via `C/carts/:cart_id/payment-sessions` avant de retenter. |

`address_id` est une adresse de cette Company. Sans choix : livraison par défaut, sinon première livraison, sinon facturation. Region, devise et canal sont vérifiés. E-mail absent à la création = pas d'e-mail de commande, sans déduction du Customer connecté. Un e-mail valide et un téléphone de réception non vide sont requis avant session de paiement dédiée et finalisation. Les autres préparations natives gardent leur contrat ; la validation finale reste obligatoire.

Sur un panier `held` ou `transferred`, les POST/DELETE de ce tableau qui écrivent le panier ou son paiement (mise à jour, lignes, promotions, méthode de livraison, taxes, Customer, collection et sessions de paiement, finalisation) renvoient 409 sans effet ; GET panier/options de livraison et calcul d'option restent disponibles. Certains adaptateurs valident leur corps avant ce contrôle : un corps invalide peut donc recevoir 400 plutôt que 409.

Pour la suppression de ligne, les taxes, la collection et les sessions de paiement, le contrôle est refait sous le verrou natif du panier. Un verrou déjà tenu pendant plus de 2 s fait échouer l'appel sans effet ; relire le panier avant de retenter. `POST .../payment-sessions` est une seule unité : refresh, collection si absente, puis session. Si la session échoue, l'unité est compensée et une collection créée par cet appel disparaît. Une collection déjà présente reste en place.

Une `cart_id` dans le corps doit correspondre à l'URL lorsqu'elle y figure. Une session/collection d'un autre panier est refusée. Le provider et son `data/client_data` restent définis par l'application ; Core ne garantit aucun PSP réel. Une finalisation conserve les totaux natifs et le premier acteur de placement ; voir [extensions](extensions.md).

## Store : commandes, retours et transferts

| Méthode / chemin | Entrée | Réponse / effet |
| --- | --- | --- |
| GET `C/orders` | Page, `q?`, `status?`, `email?`, `customer_id?`, `display_id?`, `order?` | `{orders,count,limit,offset}` ; non drafts, y compris annulées. |
| GET `C/orders/:order_id` | — | `{order}` enrichie `company` et `b2b_context`. |
| POST `C/returns` | Retour natif strict décrit dans [contrats natifs](native-api.md) | `{return}` ; contrôle Company de l'Order puis workflow natif. |
| POST `C/orders/:order_id/transfer/request` | `{description?:string,update_order_email?:boolean}` | `{order}` ; demande native pour le Customer courant. |
| POST `C/orders/:order_id/transfer/accept` | `{token:string}` non vide | `{order}` ; cible de transfert doit aussi être membre actif. |
| POST `C/orders/:order_id/transfer/decline` | `{token:string}` non vide | `{order}`. |
| POST `C/orders/:order_id/transfer/cancel` | `{}` | `{order}`. |

Tri Order : `created_at`, `updated_at`, `display_id`, `id`, préfixe `-` pour DESC, défaut `-created_at`, départage par ID. Les filtres restent intersectés avec les attributions Company avant count/pagination. Le filtre `customer_id` est une sélection, pas une permission d'auteur par défaut. Un transfert natif change le contact Customer, jamais l'attribution Company ni la provenance.

## Admin : entreprises et personnes

`A = /admin/b2b/companies`, `D = A/:company_id`. Les lectures/mutations portent les droits natifs `b2b_company` correspondants ; les routes `/customers` utilisent `customer`.

| Méthode / chemin | Entrée | Réponse / effet |
| --- | --- | --- |
| GET `A` | Page (défaut 100), `q?`, `status?`, pays/ville/devise, `order?` | `{companies,count,limit,offset}` avec projections de facturation/compteurs. |
| POST `A` | `{name,slug,currency_code?,status?,metadata?,billing_address?:Address}` | 201 `{company}` ; création transactionnelle avec facturation facultative. |
| GET `A/filter-options` | — | Options de pays/villes/devises de l'annuaire. |
| GET `D` | — | `{company}`. |
| POST `D` | Champs Company partiels | `{company}`. |
| GET `D/billing-address` | — | `{address}` ; singleton éventuellement absent. |
| POST `D/billing-address` | Adresse de facturation | `{address}` ; upsert singleton. |
| GET `D/addresses` | Page (défaut 100), `kind?` | `{addresses,count,limit,offset}`. |
| POST `D/addresses` | Address + `kind` | 201 `{address}`. |
| POST `D/addresses/:address_id` | Address partielle | `{address}` ; kind/facturation contrôlés. |
| DELETE `D/addresses/:address_id` | — | 204 ; livraison seulement. |
| GET `D/buyers` | Page (défaut 100) | `{buyers,count,limit,offset}` et projections Customer. |
| POST `D/buyers` | `{customer_id}` existant | 201 `{buyer}` ; ajout/réactivation idempotent. |
| DELETE `D/buyers/:customer_id` | — | 204 ; révocation idempotente. |
| GET `D/sales-representatives` | Page (défaut 100) | `{sales_representatives,count,limit,offset}` avec Users. |
| POST `D/sales-representatives` | `{user_id}` existant | 201 `{sales_representative}`, 200 si déjà présent. |
| DELETE `D/sales-representatives/:user_id` | — | 204. |
| GET `D/orders` | Requête de liste Order native : `fields`, filtres, `q`, `order`, page (défaut 15, max 100) | `{orders,count,limit,offset}` enrichis `b2b_context` et `company` ; Company du chemin seulement. |
| GET `/admin/b2b/customers/:customer_id/companies` | — | `{companies,buyers}` pour les appartenances actives de la personne. |

Company : nom trim 1–200, slug minuscules/chiffres/tirets 1–100 commençant par alphanumérique, devise trois minuscules (défaut `eur`), statut active/suspended (défaut active), metadata objet nullable facultatif. `email` et `phone` sont refusés. Le formulaire Admin demande une facturation ; le backend permet de la compléter ensuite. Tri annuaire : name, slug, status, currency_code, created_at, updated_at, signe `-` pour DESC, défaut `-created_at`. La recherche privée inclut projections autorisées, accents et éventuel fuzzy natif ; elle ne change pas les droits.

## Admin : groupes et audiences

`G = /admin/b2b/company-groups` ; droits natifs `b2b_company_group`. Un groupe est une audience statique, sans société parente.

| Méthode / chemin | Entrée | Réponse / effet |
| --- | --- | --- |
| GET `G` | Page, `q?`, `order?` | `{company_groups,count,limit,offset}`. |
| POST `G` | `{name,description?,metadata?}` | 201 `{company_group}`. |
| GET `G/:group_id` | — | `{company_group}`. |
| POST `G/:group_id` | Champs partiels | `{company_group}`. |
| DELETE `G/:group_id` | — | 204 ; suppression logique. |
| GET `G/:group_id/companies` | Page | `{companies,count,limit,offset}`. |
| POST `G/:group_id/companies` | `{company_ids:string[]}` 1–100 | `{company_group}` ; tous les IDs vérifiés, ajout idempotent. |
| DELETE `G/:group_id/companies/:company_id` | — | 204 ; retrait idempotent. |
| GET/POST `/admin/b2b/price-lists/:id/audience` | POST : Audience | `{company_ids,company_group_ids,commerce_types?}` ; règle native Pricing. |
| GET/POST `/admin/b2b/promotions/:id/audience` | POST : Audience | Même forme ; règles natives Promotion. |

Nom de groupe trim 1–200, description trim nullable ≤2000, metadata nullable. Tri name/created_at/updated_at, défaut `-created_at`. La limite d'ajout par appel ne limite pas le nombre total de membres.

Audience : `company_ids` et `company_group_ids` tableaux ≤100 chacun, défaut `[]` ; IDs dédupliqués et existants ; `commerce_types?` tableau 1–2 valeurs `b2c`/`b2b`. Les tableaux Company/groupe remplacent les audiences Core correspondantes ; les autres règles natives sont conservées. Omettre commerce_types conserve sa règle existante ; GET sans règle renvoie les deux commerces. Valeurs d'une même famille = audience alternative, familles distinctes combinées selon le moteur natif, sans OR implicite Company/groupe. Envoyer `[]` retire le ciblage de la famille et peut élargir une audience : relire avant modification.

## Admin : commandes et exports

| Méthode / chemin | Entrée | Réponse / effet |
| --- | --- | --- |
| GET `/admin/b2b/orders` | Requête de liste Order native (`fields`, filtres, `q`, `order`, page défaut 15, max 100), `email?`, `display_id?`, `company_id?` | `{orders,count,limit,offset}` enrichis `b2b_context` et `company`, non drafts. |
| POST `/admin/b2b/orders` | Corps ci-dessous | 201 `{order}` ; attribution et réservations natives. |
| GET `/admin/b2b/orders/:order_id` | — | `{order}` ; attribution B2B exigée. Comme le lecteur Order natif, GET/HEAD de ce chemin et de ses sous-ressources lisent aussi un Draft Company attribué ; toute autre méthode répond 404 pour un Draft, dont les écritures passent par `/admin/b2b/draft-orders`. |
| GET `/admin/b2b/orders/:order_id/context` | — | `{b2b_context,company}` ; nulls pour Order sans attribution, utilisé par widget natif. |
| GET `/admin/b2b/orders/export` | Page (défaut 20, max 100), `q?`, `status?`, `email?`, `customer_id?`, `display_id?`, `order?` (created_at, updated_at, display_id, id), `company_id?` | JSON paginé, champs Order par défaut ; poursuivre offset jusqu'à count. |
| POST `/admin/b2b/orders/export` | Filtres query Order natifs, `company_id?` | 202 `{transaction_id}` via export CSV natif puis notification/fichier. |

Corps création stricte : `company_id`, `region_id`, `sales_channel_id`, `email` valide requis ; `customer_id?`, `shipping_address_id?`, `shipping_phone?` trim 1–100 ; `items` 1–100 objets stricts `{variant_id,quantity}` avec quantité entière 1–10 000. L'acteur/origine viennent du serveur. Company active, région de même devise, éventuel Customer membre actif. Le téléphone de réception est requis après résolution d'adresse. Aucun Customer artificiel ni montant client faisant autorité. L'opération crée une Order ; elle n'encaisse pas automatiquement un paiement.

## Admin : Draft Company

`B = /admin/b2b/draft-orders`, `E = B/:id/edit`. Les droits natifs utilisent `order`. Chaque opération vérifie une Order draft attribuée B2B ; `company_id` query facultatif renforce la sélection lorsque l'adaptateur l'utilise.

| Méthode / chemin | Contrat |
| --- | --- |
| GET `B` | Requête de liste Draft native (`fields`, filtres, `order`, page) + `company_id?` → `{draft_orders,count,limit,offset}` ; chaque Draft est enrichi `b2b_context` et `company`, comme les listes Orders. |
| POST `B` | DraftCreate ci-dessous → 201 `{draft_order}`. |
| GET `B/:id` | `fields?` → `{draft_order}` enrichie `b2b_context` et `company`. |
| POST `B/:id` | `{shipping_address_id?,locale?,email?,shipping_phone?}` → `{draft_order}`. |
| DELETE `B/:id` | Suppression native du Draft attribué. |
| POST `B/:id/convert-to-order` | Validation Company active/devise/contact puis conversion native. |
| POST/DELETE `E` | Début/annulation d'édition native. |
| POST `E/items` | Ajout de lignes natives. |
| POST/DELETE `E/items/:action_id` | Mise à jour/suppression d'une action de ligne. |
| POST `E/items/item/:item_id` | Édition d'une ligne existante. |
| POST/DELETE `E/promotions` | `{promo_codes:string[]}` ; ajout/retrait natif. |
| POST `E/shipping-methods` | Ajout de méthode de livraison native. |
| POST/DELETE `E/shipping-methods/:action_id` | Édition/suppression d'une action de livraison. |
| POST/DELETE `E/shipping-methods/method/:method_id` | Édition/retrait d'une méthode existante. |
| POST `E/request` | Demande de changement native. |
| POST `E/confirm` | Confirmation de changement native. |

DraftCreate strict : `company_id`, `region_id`, `sales_channel_id` ; `customer_id?`, `email?` valide, `shipping_phone?`, `shipping_address_id?`, `locale?`, `no_notification_order?`, `promo_codes?:string[]` ≤100, `shipping_methods?` objets stricts `{name,shipping_option_id,amount>=0,data?}` ; `items?` ≤100 objets stricts `{variant_id?,title?,quantity>0,unit_price>=0?,metadata?}` avec variant_id ou title. Les champs nullish sont acceptés pour variant_id/title/unit_price/metadata. Un Draft peut être vide et sans contact final ; sa conversion exige e-mail et téléphone. Les prix négociés explicites sont conservés. Aucune réservation avant conversion ; le stock reste géré par les workflows natifs.

Les schémas d'édition, enveloppes de réponses natives et exemple du cycle sont dans [contrats natifs](native-api.md). Ne pas envoyer le corps de création Company au contrôleur Draft natif : l'adaptateur B2B restreint les mises à jour d'attribution et d'adresse.

## Effets sur les routes natives

`GET /admin/orders` et `POST /admin/orders/export` excluent les attributions B2B avant count/pagination pour tous les consommateurs. Les détails, actions, flux après-vente et paiements, clients, groupes de clients, listes de prix et promotions sont segmentés côté serveur : voir [Admin segmentation](segmentation.md). `/admin/draft-orders/:id/convert-to-order` applique aussi les préconditions de contact/Company pour un Draft B2B ; changer d'URL ne doit pas les contourner.

Le garde Store couvre les accès directs aux paniers/commandes/collections attribués (une commande Company en attente de placement comprise : `GET /store/orders/:id` renvoie vers l'API Company), les marqueurs B2B forgés et certaines expansions commerciales. `GET /store/orders` conserve l'historique personnel en excluant les IDs B2B. Le plugin fournit aussi les handlers `/store/products` et `/store/product-variants` (listes/détails) pour préserver le contexte B2C natif. Un storefront privé doit ajouter sa politique d'accès ; Core ne ferme pas automatiquement les ventes personnelles. Vérifier les collisions de routes avec les autres plugins.

## Créer une offre avec un ciblage entreprise

`POST /admin/b2b/price-lists` et `POST /admin/b2b/promotions` acceptent le corps natif de création, avec ce champ facultatif ajouté par le Core.

```json
{
  "additional_data": {
    "b2b_audience": {
      "company_ids": ["bcomp_example"],
      "company_group_ids": ["bgroup_example"]
    }
  }
}
```

Cet extrait montre uniquement le champ de ciblage. Chaque liste accepte jusqu’à 100 identifiants, qui doivent désigner des entités existantes. Le Core déduplique les identifiants et enregistre le ciblage avec les règles de l’offre. L’API `/audience` permet de relire ou de modifier ces règles après création.

## Company cart collection and private draft preparation

Core owns `GET /admin/b2b/carts` and `GET /admin/b2b/carts/:id`, independently of Quotation or Sales Proposals. List query: offset >=0 (default0), limit1..100(default20), optional company_id and q (<=200characters); the response is `{carts,count,offset,limit}`. Search covers cart reference, Company name and contact email. Query filters run before pagination/count. Detail returns `{cart}` with native fields, Company and purchase state. These are privileged merchant views, never Store projections.

`POST /admin/b2b/carts/:id/draft` accepts `{mode:"copy"|"transfer",idempotency_key:string,customer_id?:string}` and rejects unknown fields. `idempotency_key` and any supplied `customer_id` are non-empty strings of at most120 characters. The authenticated merchant supplies actor identity; Company is derived from CartContext, not a request field. Requires Company update and Order create policies; list/detail require Company read. Result: `{preparation,draft_order_id}`. A preparation stores its reserved native draft ID and state (`prepared`, `creating`, `ready`, `needs_recovery`). A successful new operation or intact `ready` replay returns201; do not infer a second draft from this status. An existing native Order with a non-`ready` preparation returns409 `needs_recovery`, never a successful automatic finalization.

Copy preserves the cart's independent purchase path. Transfer commits a Core purchase hold and permanently disables customer mutation/checkout of that cart. Neither mode creates a quotation or Sales Proposal; the private native draft can later be published explicitly through the Sales Proposals plugin. Cart completion, inconsistent ownership, empty/invalid lines and active payment sessions are refused before native creation. Core uses the same cart locks as checkout.

Idempotency is scoped by Company, cart, merchant and key. Mode and optional `customer_id` are part of the request identity; changing either requires a new key. The selected Customer must be a current active Buyer of the source Company. Without an explicit selection, the historical creator is retained only while still an active Buyer; otherwise the draft keeps the cart contact email with no Customer. Selection does not alter the cart creator or grant access. The first snapshot supplies selected quantities/prices/contact/addresses; the draft follows native tax and commercial rules and must be reviewed before publication. This operation does not promise that every cart-specific promotion or shipping adjustment transfers unchanged. A reserved native draft is never silently recreated after deletion. An interruption after creation starts retains its transfer hold and journal. If the reserved native Order exists while the journal is not `ready`, the same-key request refuses with409 `needs_recovery`; it does not attach, confirm, repair promotions or commit the transfer automatically. A `ready` response requires a server completion receipt v1, intact Company attribution and placement, and a consistent terminal transfer hold when applicable. The receipt is written atomically with `ready` only after the native workflow, initial promotion handling and transfer commit have completed. A legitimate later promotion change or removal does not invalidate this receipt. A broken invariant refuses the result. No automatic release may reopen a cart while a draft might exist. Reconcile through an authorized operational procedure; no sweeper, automatic repair or cross-merchant takeover is provided. See [operations](operations.md#cartdraftpreparation--diagnostiquer-une-opération-partielle).

`GET /admin/b2b/carts/:id/draft-preparations` lists its durable operations for authorized merchants, with offset/limit pagination and stable created_at/id order. It helps inspect a held cart after an interrupted request; it is not permission to overwrite a snapshot or release a terminal hold. The browser retains its attempt key in session storage where available to survive a reload. A different initiating merchant has a different idempotency scope.


The [source-reconciled route inventory](api-route-inventory.md) enumerates exported methods and alias delegation. Counts are structural evidence only.

Un `ready` historique dépourvu de reçu serveur d’achèvement v1 donne également409 `needs_recovery`. Le statut historique seul ne prouve pas la fin du workflow. Aucun champ de reçu fourni par le client n’est accepté ; aucune migration automatique de ces anciens résultats n’est effectuée.

For these recovery refusals, **HTTP409 is the transport contract** and `needs_recovery` is the persisted preparation state to inspect. Do not expect a JSON `code` or `error_code` field with that value: Medusa’s native error handler controls the response envelope. Error messages are human diagnostics, not stable client protocol. Read the authorized preparation listing and reconcile the native state before deciding an action.
