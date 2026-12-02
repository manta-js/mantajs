# Contrats natifs délégués

[API B2B](api.md) · [Inventaire](routes.md) · [Compatibilité](compatibility.md)

Core délègue les opérations décrites ici aux contrôleurs/workflows Medusa de la version épinglée. Cette page fournit les formes utiles hors ligne ; les types et validateurs de cette version restent l'autorité pour les champs natifs supplémentaires. Une mise à niveau impose de comparer ces schémas et rejouer les exemples. Cette délégation ne retire aucun contrôle Company décrit dans [API](api.md).

## Catalogue

Les chemins Company products/product-variants réutilisent les middlewares natifs de liste/détail. `fields` sélectionne/étend les champs autorisés, `limit`/`offset` paginent, `order` règle le tri ; le contrat natif conserve ses limites et defaults, qui ne sont pas ceux du helper Page Core. Fournir explicitement `limit=20&offset=0` dans une intégration portable. `region_id`, `sales_channel_id` et `cart_id?` ajoutent les contraintes Company expliquées dans [API](api.md).

Produits : les sélections usuelles sont `id`, `handle`, `q`, `collection_id`, `category_id`, `type_id`, `tag_id`, `sales_channel_id`, avec valeurs multiples encodées selon la syntaxe query native ; les variantes conservent leurs filtres natifs, notamment `id`, `product_id`, `sku`. Les sélections de prix dépendent de la région et des champs demandés. Ne pas supposer que toutes les relations internes sont exposables : le garde refuse les expansions commerciales sensibles. Les réponses de listes sont `{products/variants,count,limit,offset}`, les détails `{product}` / `{variant}`. Une fiche produit ne prouve ni la vendabilité ni le succès d'un checkout.

## Paiement, livraison, contact

| Schéma / appel | Corps | Réponse |
| --- | --- | --- |
| Création de collection | `{cart_id:string}`, facultatif si déjà dans l'URL | `{payment_collection,cart}` ; crée si absente. |
| Mise à jour de session | `{client_data:Record<string,unknown>}` requis | `{cart,payment_collection}`. L'ID session est vérifié depuis le panier. |
| Calcul de livraison | `{cart_id:string,data?:Record<string,unknown>}` | `{shipping_option}` avec `calculated_price`, `amount`, `is_tax_inclusive`. Cart ID facultatif dans le corps si présent dans l'URL. |
| Attachement Customer au panier | Schéma StoreUpdateCartCustomer natif, sans identité cible libre ; envoyer `{}` dans le parcours de base | `{cart}`. Le Customer authentifié devient le contact natif ; l'e-mail explicite et le créateur historique restent distincts. |

La création de session accepte `{provider_id,data?}` ; les champs dans data/client_data dépendent du provider. Une application ne doit jamais demander au client un secret serveur. La réception du token/secret client d'un PSP suit son contrat natif et ses exigences de sécurité.

## Retour Store

Le corps de `POST C/returns` est strict au niveau supérieur :

```ts
type ReturnInput = {
  order_id: string;
  items: { id: string; quantity: number; reason_id?: string | null; note?: string | null }[];
  return_shipping: { option_id: string; price?: number };
  note?: string | null;
  receive_now?: boolean;
  location_id?: string | null;
};
```

Les IDs `items.id` désignent les lignes Order natives, quantité ≥1 ; les règles effectives de quantité retournable, localisation, livraison et réception sont contrôlées par le workflow natif. La réponse est `{return}`. Le contrôle Company est effectué avant invocation. `receive_now` implique un effet de réception natif ; un portail acheteur destiné à autoriser uniquement une demande doit ajouter sa politique métier et ne pas exposer aveuglément tous les champs natifs.

## Transfert de contact Order

Request reçoit `{description?:string,update_order_email?:boolean}`, accept/decline `{token:string}` non vide, cancel `{}`. La réponse est `{order}`. Le workflow natif gère le token et son cycle. L'acceptation vérifie en plus que la cible active appartient à Company. Un transfert Customer n'est jamais un transfert vers une autre Company.

## Draft : schémas d'édition

Les chemins ci-dessous sont relatifs à `E=/admin/b2b/draft-orders/:id/edit`. Le contrôleur possède la vérification de l'attribution B2B puis appelle l'opération native. Tous les champs ci-dessous sont facultatifs sauf lorsqu'ils sont marqués requis. `nullish` accepte absence ou null. Les nombres sont validés par le schéma natif et le workflow ; ne pas substituer les contraintes d'une ligne acheteur à une ligne Draft marchande.

| Appel | Corps utile |
| --- | --- |
| POST `E`, DELETE `E`, POST `E/request`, POST `E/confirm` | `{}` ; les paramètres d'acteur viennent de l'authentification. |
| POST `E/items` | `{items:[{variant_id?,title?,quantity,unit_price?,compare_at_unit_price?,internal_note?,allow_backorder?,metadata?}]}` ; items requis, quantité numérique requise, variant_id ou title requis pour chaque ligne. Prix nullish, note nullish, metadata objet facultatif. |
| POST `E/items/:action_id` | `{quantity,unit_price?,compare_at_unit_price?,internal_note?}` ; quantité requise ; prix nullish. |
| DELETE `E/items/:action_id` | `{}`. |
| POST `E/items/item/:item_id` | `{quantity,unit_price?,compare_at_unit_price?,internal_note?,metadata?}` ; quantité requise, prix/metadata nullish. |
| POST/DELETE `E/promotions` | `{promo_codes:string[]}` requis. |
| POST `E/shipping-methods` | `{shipping_option_id,custom_amount?,description?,internal_note?,metadata?}` ; option requise. |
| POST `E/shipping-methods/:action_id` | `{shipping_option_id,custom_amount?,description?,internal_note?,metadata?}` ; option requise ; autres valeurs nullish. |
| DELETE `E/shipping-methods/:action_id` | `{}`. |
| POST `E/shipping-methods/method/:method_id` | `{shipping_option_id?,custom_amount?,internal_note?}` ; note nullish. |
| DELETE `E/shipping-methods/method/:method_id` | `{}`. |

Les opérations d'édition retournent généralement `{draft_order_preview}` ; le preview décrit une modification en cours, pas une commande convertie. La suppression d'un Draft retourne l'enveloppe native `{id,object,deleted}` ; la conversion retourne `{order}`. Les créations/lectures/mises à jour B2B fournissent `{draft_order}` comme décrit dans [API](api.md).

Le détail Draft natif lit aussi le Draft avec `sdk.admin.order.retrieve` et le preview Order. Pour un Draft Company attribué, ces lectures GET/HEAD passent par `/admin/b2b/orders/:id` et ses sous-ressources ; POST et DELETE y répondent 404, et toute écriture de Draft reste sur `/admin/b2b/draft-orders`. Il en va de même pour les flux de commande B2B : une création `POST /admin/b2b/{returns,claims,exchanges,order-edits,payment-collections}` qui nomme le Draft répond 404, et les enregistrements d'un Draft sous `/admin/b2b/{returns,claims,exchanges,order-changes,payments,payment-collections,fulfillments}/:id` restent lisibles en GET/HEAD mais répondent 404 à toute autre méthode. Voir [Admin segmentation](segmentation.md).

## Exécution générique des workflows

`POST /admin/workflows-executions/:workflow_id/run` et les continuations `steps/success`/`steps/failure` répondent 403 pour deux listes exactes : les workflows de politique de la suite (`b2b-*` de Core, `company-bank-cart`, `bank-complete-cart`, `b2b-confirm-proposition`, `consignment-*`) et tous les workflows natifs enregistrés par `createWorkflow` dans le graphe épinglé Medusa 2.23.1 (349 IDs de registre statique, incluant Cloud/scripts de migration ; paniers, lignes de taxe, réservations, expéditions, liens, Drafts, commandes et flux). Ces primitives n'appliquent pas la segmentation : utiliser leurs routes Admin dédiées. Le registre natif est généré et revu (`src/lib/native-workflow-ids.ts`) ; une mise à niveau Medusa impose de le régénérer. Seuls `import-products` et `import-products-as-chunks` restent exécutables par le runner générique, pour l'import produit natif. Un autre ID reste exécutable seulement si son enregistrement SDK effectif ne porte pas de schedule ; son plugin porte sa politique HTTP. Le contrôle de schedule conserve la casse de l’ID décodé ; les listes statiques sont comparées sans casse. Un nom préfixé `job-` seul ne prouve pas une tâche planifiée. Un appel backend `workflow(container).run()` n'est pas filtré : la route ou l'adaptateur de l'application qui l'expose applique lui-même le périmètre Company ou personnel. Les lectures `GET /admin/workflows-executions[/:id]` restent un accès Admin transverse aux deux espaces. Politique de protection et responsabilité des extensions : [Admin segmentation](segmentation.md#generic-workflow-http-runner).

## Réservations

`/admin/reservations` exclut des listes les réservations portant sur une ligne de commande Company, attribuée ou en attente de placement, et répond 404 sur leur détail, mise à jour et suppression. `POST /admin/reservations` répond 404 pour un `line_item_id` Company. Les réservations sans ligne ou sur une commande personnelle gardent le comportement natif.

Cycle : créer le Draft Company → commencer `POST E` → modifier items/livraison/promotions → demander `POST E/request` → confirmer `POST E/confirm` → convertir `POST /admin/b2b/draft-orders/:id/convert-to-order`. Les contraintes d'état natives peuvent refuser une étape déjà exécutée ou incohérente ; relire le Draft/preview avant retry. `DELETE E` annule l'édition, pas nécessairement l'Order draft elle-même.

GET Draft conserve `fields` et les filtres natifs de liste : `id`, `q`, région, canal, Customer, dates `created_at/updated_at` avec opérateurs natifs, `limit/offset/order`, plus `company_id` pour le périmètre B2B. Le default de liste natif est 50 ; envoyer explicitement `limit/offset` et suivre count. Pour un détail, les champs étoilés sont normalisés par Medusa ; ne pas transmettre directement une expansion HTTP brute à Query dans une extension.

## Exports natifs

POST `/admin/b2b/orders/export` est l'export Orders natif avec intersection des IDs Company et exclusion des Drafts. Les filtres et la sélection query natifs sont validés avant l'appel. L'export est asynchrone : 202 avec `transaction_id`, puis notification et fichier via les providers Notification/File de l'application. GET sur ce chemin est un autre contrat : JSON paginé, sans génération de fichier.

POST `/admin/orders/export` exporte les commandes personnelles. POST `/admin/customers/export` remplace le workflow natif par `b2b-export-scoped-customers` : Customers B2C, `orders` personnelles seulement, corps `{format?: "csv" | "json", batch_size?}` et réponse 202 `{transaction_id}`. Les colonnes ajoutées au hook natif `customerDataExport` doivent aussi être enregistrées sur `exportScopedCustomersWorkflow.hooks.customerDataExport` ; voir [Admin segmentation](segmentation.md#exports).

Le worker, le stockage accessible au destinataire et la confidentialité de l'URL de téléchargement doivent être configurés et éprouvés dans l'application cible. Un fichier généré avec un provider local n'est pas une preuve de diffusion sécurisée en production.
