---
title: "L’API de Core"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/core/api/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/core/api.md"
---

# L’API de Core

Source: https://mantajs.com/fr/docs/core/api/

Raccordez votre application aux achats entreprise avec ces routes HTTP. L’API Store est appelée pour un client connecté depuis la boutique côté client ; l’API Admin est appelée pour un utilisateur marchand authentifié. Les deux s’exécutent dans votre backend Medusa et utilisent son authentification. Choisissez la bonne famille de routes, puis suivez l’exemple complet de commande ci-dessous.

<a id="what-changes-on-medusa-s-routes"></a>
## Routes personnelles et routes entreprise

L’installation de Core modifie les routes natives ci-dessous : elles retournent uniquement les ressources personnelles et refusent l’accès aux commandes entreprise individuelles. Utilisez les routes B2B correspondantes pour les achats entreprise.

- `GET /admin/orders` et `POST /admin/orders/export` retournent uniquement les commandes personnelles. Les commandes entreprise sont sous `/admin/b2b/orders`.
- `GET /admin/orders/:id` et `GET /admin/draft-orders/:id` retournent HTTP 404 pour une commande ou un brouillon de commande entreprise.
- `GET /admin/draft-orders` exclut aussi les brouillons de commande entreprise. Consultez-les sous `/admin/b2b/draft-orders`.
- `GET /admin/reservations` exclut les réservations des commandes entreprise ; elles se trouvent sous `/admin/b2b/reservations`.
- `GET /store/orders` retourne uniquement les commandes personnelles.
- `GET /store/orders/:id` refuse une commande entreprise avec HTTP 403. Consultez-la avec `/store/b2b/companies/:company_id/orders/:order_id`.

<a id="who-is-calling"></a>
## Authentification et accès

| Routes | Authentification | Accès |
| --- | --- | --- |
| `/store/b2b` | Une clé publiable (`x-publishable-api-key`) et un client connecté (session ou jeton Bearer). | Le serveur identifie le client grâce à l’authentification. Les routes sous `/store/b2b/companies/:company_id` exigent aussi une entreprise active et un rattachement d’acheteur actif. |
| `/admin/b2b` | Un utilisateur Admin connecté (session ou jeton Bearer). Les clés API secrètes Medusa ne sont pas acceptées. | Les contrôles de permissions du backend Medusa s’appliquent à chaque opération. |

Gardez les identifiants Admin côté backend ; ne les transmettez jamais à la boutique.

<a id="store-routes"></a>
## Routes Store

Remplacez `:company_id` par l’identifiant de l’entreprise choisie par le client connecté. Listez ses entreprises avec `GET /store/b2b/me/companies`.

<a id="store-routes-1"></a>
### Entreprises et catalogue

| Méthode et chemin | Rôle |
| --- | --- |
| `GET /store/b2b/me/companies` | Lister les entreprises actives du client connecté. |
| `POST /store/b2b/me/companies` | Créer une entreprise dont le client connecté est le seul acheteur. |
| `GET /store/b2b/companies/:company_id` | Lire l’entreprise accessible à l’acheteur connecté. |
| `GET /store/b2b/companies/:company_id/products` | Lister les produits avec les prix entreprise. |
| `GET /store/b2b/companies/:company_id/products/:id` | Lire un produit avec les prix entreprise. |
| `GET /store/b2b/companies/:company_id/product-variants` | Lister les variantes avec les prix entreprise. |
| `GET /store/b2b/companies/:company_id/product-variants/:id` | Lire une variante avec les prix entreprise. |

Pour les routes produits et variantes, `region_id` est obligatoire ; sa devise doit être celle de l’entreprise. Précisez `sales_channel_id` si la clé publiable couvre plusieurs canaux. Un `cart_id` fourni doit appartenir à cette entreprise et utiliser la même région et le même canal.

<a id="store-routes-4"></a>
### Créer une entreprise depuis la boutique

Envoyez `POST /store/b2b/me/companies` avec les champs ci-dessous. La réponse est HTTP 201 `{company}`. Le corps de la requête ne peut définir ni identifiant client, ni statut, ni groupe, ni `metadata`.

| Champ | Utilisation |
| --- | --- |
| `name` | Obligatoire. Nom de l’entreprise, de 1 à 200 caractères. |
| `currency_code` | Obligatoire. Trois lettres minuscules, par exemple `eur`. |
| `billing_address` | Obligatoire. Un objet contenant au moins `address_1`, `city`, `postal_code` et `country_code` (deux lettres minuscules). |

Les champs facultatifs de l’adresse de facturation et leurs limites figurent dans la [référence HTTP de Core](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/api.md).

> `POST /store/b2b/me/companies` permet à tout client connecté de créer une entreprise. Cela ne donne aucun prix entreprise. Pour un portail géré manuellement, utilisez `validateRegistration` pour contrôler la création d’entreprise depuis la boutique : voir [Personnaliser Core](extending.md#register-an-extension).

<a id="store-routes-9"></a>
### Adresses

| Méthode et chemin | Rôle |
| --- | --- |
| `GET · POST /store/b2b/companies/:company_id/addresses` | Lister ou ajouter des adresses partagées. POST accepte les champs d’adresse natifs avec `kind` et `label` facultatifs ; consultez la [référence HTTP de Core](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/api.md) pour leur format complet. |
| `GET · POST · DELETE /store/b2b/companies/:company_id/addresses/:address_id` | Lire ou modifier une adresse. Seules les adresses de livraison peuvent être supprimées (suppression logique). Réponse en lecture : `{address}`. Réponse à la suppression : `{id,object:"address",deleted:true,parent:company}`. |

<a id="store-routes-11"></a>
### Paniers et finalisation

Lorsqu’un corps de requête contient `cart_id`, il doit correspondre à l’identifiant du panier dans l’URL.

| Méthode et chemin | Rôle |
| --- | --- |
| `GET · POST /store/b2b/companies/:company_id/carts` | Lister les paniers entreprise (`{carts,count,limit,offset}`), ou en créer un avec les champs ci-dessous (HTTP 201 `{cart}`). |
| `GET · POST /store/b2b/companies/:company_id/carts/:cart_id` | Lire ou modifier le panier avec `address_id`, `email` ou `shipping_address`. Renvoie `{cart}`, dont `cart.b2b_purchase_state`. |
| `POST /store/b2b/companies/:company_id/carts/:cart_id/line-items` | Ajouter un article avec `{variant_id,quantity}`. La quantité est un entier de 1 à 10 000. Renvoie `{cart}`. |
| `POST · DELETE /store/b2b/companies/:company_id/carts/:cart_id/line-items/:line_id` | Modifier `{quantity}` ou retirer un article. La quantité est un entier de 1 à 10 000. Renvoie `{cart}`. |
| `POST /store/b2b/companies/:company_id/carts/:cart_id/promotions` | Appliquer, retirer ou remplacer des codes avec `{promo_codes,action?}`. `action` vaut `add` (par défaut), `remove` ou `replace`. Renvoie `{cart}` avec le résultat des promotions Medusa. |
| `GET /store/b2b/companies/:company_id/carts/:cart_id/shipping-options` | Lister les options de livraison disponibles pour le panier. Renvoie `{shipping_options}`. |
| `POST /store/b2b/companies/:company_id/carts/:cart_id/shipping-options/:option_id/calculate` | Calculer le prix de cette option de livraison avec `{data?,cart_id?}`. Renvoie `{shipping_option}`. |
| `POST /store/b2b/companies/:company_id/carts/:cart_id/shipping-methods` | Choisir un mode de livraison avec `{option_id}`. Renvoie `{cart}`. |
| `POST /store/b2b/companies/:company_id/carts/:cart_id/taxes` | Recalculer les taxes avec Medusa. Renvoie `{cart}`. |
| `POST /store/b2b/companies/:company_id/carts/:cart_id/customer` | Définir `cart.customer_id` avec le client connecté. Le créateur et l’e-mail déjà saisi ne changent pas. Renvoie `{cart}`. |
| `POST /store/b2b/companies/:company_id/carts/:cart_id/payment-collections` | Créer la collection de paiement du panier, ou renvoyer celle qui existe, avec `{cart_id?}`. Renvoie `{payment_collection,cart}`. |
| `POST /store/b2b/companies/:company_id/carts/:cart_id/payment-sessions` | Ouvrir une session de paiement avec `{provider_id,data?}`. Le panier doit avoir `email` et `shipping_address.phone`. Renvoie `{cart,payment_collection}`. |
| `POST /store/b2b/companies/:company_id/carts/:cart_id/payment-sessions/:session_id` | Modifier une session de paiement de ce panier avec `{client_data}`. Renvoie `{cart,payment_collection}`. |
| `POST /store/b2b/companies/:company_id/carts/:cart_id/complete` | Passer la commande entreprise. Le panier doit avoir `email` et `shipping_address.phone`. Envoyer `{}`. Renvoie `{order}`. |

<a id="store-routes-14"></a>
### Créer un panier entreprise

| Champ | Utilisation |
| --- | --- |
| `region_id` | Obligatoire. Région utilisant la devise de l’entreprise. |
| `sales_channel_id` | Obligatoire. Un canal couvert par la clé publiable. |
| `address_id` | Facultatif. Une adresse de l’entreprise à utiliser pour la livraison. |
| `email` | Facultatif à la création. À renseigner explicitement ; il n’est pas repris du client. Obligatoire avant le paiement et la finalisation. |
| `shipping_address` | Facultatif. Des champs d’adresse propres au panier qui complètent ou remplacent l’adresse copiée. Ils ne modifient pas le carnet d’adresses de l’entreprise. |

`address_id` et `shipping_address` peuvent être utilisés ensemble. Sans `address_id`, Core copie l’adresse de livraison par défaut ; à défaut, la première adresse de livraison ; sinon, l’adresse de facturation.

<a id="store-routes-17"></a>
### Commandes, retours et transferts de commande

| Méthode et chemin | Rôle |
| --- | --- |
| `GET /store/b2b/companies/:company_id/orders` · `GET /store/b2b/companies/:company_id/orders/:order_id` | Lister les commandes de l’entreprise ou en lire une. Chacune inclut `company` et `b2b_context`. |
| `POST /store/b2b/companies/:company_id/returns` | Créer un retour Medusa pour une commande entreprise. Utiliser le corps natif avec `order_id`, `items` et `return_shipping` ; voir les [contrats HTTP natifs](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/native-api.md). Renvoie `{return}`. |
| `POST /store/b2b/companies/:company_id/orders/:order_id/transfer/request` | Demander un transfert avec `{description?,update_order_email?}`. Renvoie `{order}`. |
| `POST /store/b2b/companies/:company_id/orders/:order_id/transfer/accept` | Accepter un transfert avec `{token}`. Renvoie `{order}`. |
| `POST /store/b2b/companies/:company_id/orders/:order_id/transfer/decline` | Refuser un transfert avec `{token}`. Renvoie `{order}`. |
| `POST /store/b2b/companies/:company_id/orders/:order_id/transfer/cancel` | Annuler un transfert avec `{}`. Renvoie `{order}`. |

Ces routes utilisent le transfert de commande natif Medusa. L’acheteur connecté demande le transfert de la commande vers son compte et doit être acheteur actif de l’entreprise. Son rattachement doit encore être actif à l’acceptation. La commande reste liée à la même entreprise. Ce parcours est distinct du mode `transfer` d’un panier vers un brouillon de commande.

<a id="store-example"></a>
## Exemple : panier entreprise et finalisation

Exécutez cet exemple avec la version de Node.js de votre application Medusa. Il passe une commande sur un backend de test avec un prestataire de paiement configuré. Un prestataire exigeant une confirmation du client nécessite son propre parcours frontend avant la finalisation.

<a id="store-example-1"></a>
### Coordonnées de l’acheteur

Renseignez l’e-mail de l’acheteur connecté dans `cart.email` et le téléphone dans `shipping_address.phone`. Ces champs du panier sont requis pour démarrer le paiement et passer la commande. L’exemple ci-dessous récupère l’e-mail de l’acheteur avec la route Medusa `GET /store/customers/me`.

<a id="store-example-3"></a>
### Préparer les données

| Variable | Où la trouver |
| --- | --- |
| `MEDUSA_BACKEND_URL` | L’URL de votre backend Medusa. |
| `MEDUSA_CUSTOMER_TOKEN` | Le jeton obtenu par l’authentification client native. |
| `MEDUSA_PUBLISHABLE_KEY` | Une clé publiable couvrant le canal de vente. |
| `COMPANY_ID` | Une entreprise active du client, avec une adresse de facturation complète. Core détermine l’adresse de livraison selon l’ordre de repli décrit ci-dessus. |
| `REGION_ID`, `SALES_CHANNEL_ID` | Une région existante dans la devise de l’entreprise et un canal de vente. |
| `VARIANT_ID`, `PAYMENT_PROVIDER_ID` | Une variante en stock ayant un prix dans cette devise et ce canal, et un prestataire de paiement de test configuré. |

<a id="store-example-5"></a>
### Enregistrer le script

Enregistrez le code ci-dessous dans `company-cart.mjs`. Exportez les variables ci-dessus dans votre terminal.

company-cart.mjs

```js
// company-cart.mjs — node company-cart.mjs against a test backend.
const names = ["MEDUSA_BACKEND_URL", "MEDUSA_CUSTOMER_TOKEN", "MEDUSA_PUBLISHABLE_KEY",
  "COMPANY_ID", "REGION_ID", "SALES_CHANNEL_ID", "VARIANT_ID", "PAYMENT_PROVIDER_ID"]
for (const name of names) {
  if (!process.env[name]) throw new Error(`Missing environment variable: ${name}`)
}
const env = process.env
async function store(path, data) {
  const response = await fetch(`${env.MEDUSA_BACKEND_URL}${path}`, {
    method: data === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      "x-publishable-api-key": env.MEDUSA_PUBLISHABLE_KEY,
      Authorization: `Bearer ${env.MEDUSA_CUSTOMER_TOKEN}`,
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  })
  const payload = await response.json()
  if (!response.ok) throw new Error(JSON.stringify(payload))
  return payload
}
const C = `/store/b2b/companies/${encodeURIComponent(env.COMPANY_ID)}`
await store(C) // checks this signed-in customer’s active membership
await store(`${C}/products?region_id=${encodeURIComponent(env.REGION_ID)}&sales_channel_id=${encodeURIComponent(env.SALES_CHANNEL_ID)}&limit=20&offset=0`)
const { customer } = await store("/store/customers/me")
const { cart } = await store(`${C}/carts`, {
  region_id: env.REGION_ID, sales_channel_id: env.SALES_CHANNEL_ID,
  email: customer.email, shipping_address: {
    first_name: "Alice", last_name: "Example", address_1: "10 Example Street",
    city: "Lyon", postal_code: "69001", country_code: "fr", phone: "+33000000000",
  },
})
const P = `${C}/carts/${cart.id}`
await store(`${P}/line-items`, { variant_id: env.VARIANT_ID, quantity: 1 })
const { shipping_options } = await store(`${P}/shipping-options`)
if (!shipping_options.length) throw new Error("Prepare an eligible test shipping option")
await store(`${P}/shipping-methods`, { option_id: shipping_options[0].id })
await store(`${P}/payment-sessions`, { provider_id: env.PAYMENT_PROVIDER_ID })
const { order } = await store(`${P}/complete`, {})
console.log({ company_id: env.COMPANY_ID, cart_id: cart.id, order_id: order.id })
```

<a id="store-example-8"></a>
### Exécuter l’exemple

```bash
node company-cart.mjs
```

Le script affiche les identifiants de l’entreprise, du panier et de la commande.

<a id="admin-routes"></a>
## Routes Admin

<a id="admin-routes-0"></a>
### Entreprises et acheteurs

| Méthode et chemin | Rôle |
| --- | --- |
| `GET · POST /admin/b2b/companies` | Lister ou créer les entreprises, avec une adresse de facturation facultative. |
| `GET · POST /admin/b2b/companies/:company_id` | Lire ou modifier une entreprise. |
| `GET /admin/b2b/buyers` · `GET /admin/b2b/buyers/:id` | Lister les acheteurs ou lire le détail de leur client natif. `:id` est l’identifiant du client Medusa. |
| `POST /admin/b2b/companies/:company_id/buyers` · `DELETE /admin/b2b/companies/:company_id/buyers/:customer_id` | Ajouter ou réactiver avec `{customer_id}`, ou révoquer le rattachement. `validateBuyerGrant` peut refuser l’activation. Répéter la même demande ne crée pas de nouveau rattachement. |
| `POST /admin/b2b/companies/:company_id/buyers/create` | Créer un client invité natif et son rattachement à l’entreprise avec `{email,first_name?,last_name?,phone?}`. Aucune identité de connexion boutique ni invitation n’est créée. Un e-mail existant renvoie HTTP 422 `duplicate_error` ; associez plutôt ce client avec `POST /admin/b2b/companies/:company_id/buyers`. Les droits de modification de l’entreprise et de création de client sont requis. |
| `GET · POST /admin/b2b/companies/:company_id/addresses` | Lister ou ajouter des adresses dans le carnet partagé de l’entreprise. |

Une inscription Store ultérieure crée un client distinct et ne récupère pas le rattachement invité à l’entreprise. Associez explicitement le client enregistré pour autoriser ses achats pour l’entreprise. Révoquer l’ancien rattachement invité conserve son client historique.

<a id="admin-routes-3"></a>
### Groupes, prix et promotions

| Méthode et chemin | Rôle |
| --- | --- |
| `GET · POST /admin/b2b/company-groups` | Lister ou créer les groupes d’entreprises. Gérer leurs membres sous `/admin/b2b/company-groups/:group_id/companies`. |
| `GET · POST /admin/b2b/price-lists/:id/audience` | Lire ou remplacer l’audience d’une liste de prix. |
| `GET · POST /admin/b2b/promotions/:id/audience` | Lire ou remplacer l’audience d’une promotion. |
| `POST /admin/b2b/price-lists` | Créer une liste de prix avec les champs de ciblage ci-dessous. |
| `POST /admin/b2b/promotions` | Créer une promotion avec les champs de ciblage ci-dessous. |
| `GET · POST /admin/b2b/campaigns` | Lister ou créer les campagnes du contexte d’achat B2B, avec budgets et dates natifs. Le ciblage reste porté par leurs promotions. |
| `GET · POST · DELETE /admin/b2b/campaigns/:id` | Lire, modifier ou supprimer une campagne B2B selon le contrat Campaign natif. |
| `POST /admin/b2b/campaigns/:id/promotions` | Associer avec `{add?:string[],remove?:string[]}`. Ajouter des promotions exclusivement B2B et non rattachées ; une promotion partagée B2C/B2B ne peut rejoindre une campagne B2B. Retirer seulement les promotions appartenant déjà à cette campagne. |

<a id="admin-routes-5"></a>
### Commandes et paniers

| Méthode et chemin | Rôle |
| --- | --- |
| `GET · POST /admin/b2b/orders` | Lister les commandes entreprise ou en créer une pour une entreprise. |
| `GET · POST /admin/b2b/draft-orders` | Lister ou créer les brouillons de commande entreprise avec le parcours de brouillon Medusa. |
| `GET /admin/b2b/carts` · `GET /admin/b2b/carts/:id` | Lister les paniers entreprise ou en lire un avec son entreprise et son objet `purchase_state`. Liste : `{carts,count,offset,limit}`. Détail : `{cart}`. |
| `POST /admin/b2b/carts/:id/draft` | Créer un brouillon de commande depuis un panier. Les champs et les nouvelles tentatives sont expliqués ci-dessous. Renvoie HTTP 201 `{preparation,draft_order_id}`. |
| `GET /admin/b2b/carts/:id/draft-preparations` | Lire l’historique des préparations du panier, du plus récent au plus ancien, avec `offset` et `limit`. États : `prepared`, `creating`, `ready`, `needs_recovery`. |

Filtrez `GET /admin/b2b/carts` avec `company_id` ou `q` (tous deux facultatifs). La pagination utilise `limit` (1 à 100, 20 par défaut) et `offset` (0 ou plus, 0 par défaut).

<a id="admin-routes-8"></a>
### Réglages et recherche

| Méthode et chemin | Rôle |
| --- | --- |
| `GET · POST /admin/b2b/settings/commerce` | Lire ou modifier le mode de commerce. POST accepte `{mode:"mixed"\|"b2b_only"}`. |
| `GET /admin/b2b/search` | Recherche globale native avec le segment B2B pour commandes, acheteurs, listes de prix et promotions. Validation des entités, droits et forme de réponse restent natifs. Recherchez les entreprises dans leur annuaire, pas comme une entité de la recherche globale. |

<a id="admin-routes-10"></a>
### Cibler les listes de prix et promotions

`POST /admin/b2b/price-lists` et `POST /admin/b2b/promotions` reçoivent le corps habituel Medusa et un champ de ciblage (jusqu’à 100 identifiants par liste) :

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

- Il suffit qu’une valeur de la liste corresponde.
- Si des entreprises et des groupes d’entreprises sont indiqués, les deux conditions doivent être remplies.
- Par exemple, cibler l’entreprise A et le groupe G applique l’offre à A si A appartient à G. Cela ne l’applique pas à toutes les entreprises de G.

À la création, `additional_data.b2b_audience` accepte uniquement `company_ids` et `company_group_ids`. Pour remplacer l’audience ensuite, utilisez les routes `/audience` avec ces champs et le tableau facultatif `commerce_types`.

- Sur les routes `/audience`, `[]` retire la restriction de cette liste et peut élargir l’audience.
- Les routes `/audience` acceptent aussi `commerce_types` : `b2b`, `b2c` ou les deux. L’omettre conserve la règle de commerce existante.

```json
{
  "company_ids": ["bcomp_example"],
  "company_group_ids": ["bgroup_example"],
  "commerce_types": ["b2b"]
}
```

<a id="admin-routes-17"></a>
### Préparer un brouillon de commande depuis un panier

Envoyez `POST /admin/b2b/carts/:id/draft` avec uniquement les champs suivants. Tout autre champ, dont `company_id` ou un identifiant d’acteur, est refusé avec HTTP 400. Le serveur détermine l’entreprise et l’utilisateur Admin.

| Champ | Utilisation |
| --- | --- |
| `mode` | Obligatoire. `copy` conserve le panier achetable. `transfer` le passe à `transferred` après création du brouillon : les modifications des acheteurs sont bloquées, mais les lectures autorisées restent possibles. |
| `idempotency_key` | Obligatoire. Une clé non vide, de 120 caractères maximum. Réutilisez-la pour réessayer la même demande. |
| `customer_id` | Facultatif. Client à associer au brouillon de commande ; il doit être acheteur actif de l’entreprise. |

La réponse est HTTP 201 `{preparation,draft_order_id}`, y compris lors d’une nouvelle tentative réussie de la même demande. Le brouillon reste privé ; cette opération ne publie ni devis ni proposition commerciale.

| État de préparation | Signification |
| --- | --- |
| `prepared` | L’instantané du panier a été enregistré. |
| `creating` | Le brouillon de commande natif est en cours de création. |
| `ready` | Le brouillon et ses liens entreprise sont créés. |
| `needs_recovery` | La préparation est incomplète et demande une vérification backend. Aucune réparation automatique n’est fournie. |

Utilisez une nouvelle clé pour changer le mode ou le client ; les changer avec la même clé renvoie HTTP 409. Après une interruption, consultez l’historique avec `GET /admin/b2b/carts/:id/draft-preparations`. Une préparation en `needs_recovery` n’est pas réparée par une nouvelle tentative. La [référence des extensions Core](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/extensions.md) détaille les règles des champs et des reprises.

Ces tableaux présentent les principales opérations marchandes. Consultez l’[inventaire complet des routes](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/api-route-inventory.md) pour les autres routes et leurs alias.

<a id="common-formats"></a>
## Formats courants

<a id="common-formats-0"></a>
### Pagination

Les listes Core utilisent `limit` (1 à 100) et `offset` (0 ou plus), sauf les routes de catalogue et de brouillons de commande, qui suivent les paramètres Medusa. Les valeurs par défaut figurent ci-dessous :

| Liste | Limite par défaut |
| --- | --- |
| Listes Core, sauf indication contraire | 20 |
| Entreprises et adresses d’entreprise Admin ; acheteurs d’une entreprise (`…/companies/:company_id/buyers`) | 100 |
| Commandes Admin | 15 |
| Catalogue et brouillons de commande | Paramètres propres à la route Medusa |

Les réponses incluent la collection, `count`, `limit` et `offset`.

<a id="common-formats-4"></a>
### Erreurs et cache

Les erreurs utilisent le format Medusa `{type,message,code?}`. Les réponses B2B utilisent `Cache-Control: private, no-store`.

| Statut HTTP | Signification |
| --- | --- |
| 400 | Données invalides |
| 401 | Client ou utilisateur Admin non connecté |
| 403 | Accès refusé (appartenance à l’entreprise ou permission Admin), ou commande entreprise consultée par une route personnelle |
| 404 | Ressource introuvable, ou hors de cette entreprise ou du segment de la route |
| 409 | Opération incompatible avec l’état du panier ou de la préparation, ou réutilisation d’une clé d’idempotence avec des champs différents. |
| 422 | `duplicate_error` : l’e-mail de création de l’acheteur existe déjà. Associez explicitement le client existant. |

<a id="common-formats-7"></a>
### État du panier

Dans les réponses Store, `cart.b2b_purchase_state` est une chaîne : `open`, `held` ou `transferred`. Dans les réponses Admin, cet état se trouve sous `cart.purchase_state.state`.

| État | Signification |
| --- | --- |
| `open` | Aucun module ne bloque les modifications des acheteurs. Les autres contrôles du panier et d’accès restent applicables. |
| `held` | Bloqué par un blocage d’achat (purchase hold) d’un autre module ou d’un transfert Core panier vers brouillon interrompu. Les modifications des acheteurs sont refusées ; les lectures autorisées restent possibles. |
| `transferred` | Transféré vers un brouillon de commande. Les modifications des acheteurs sont refusées. Les acheteurs autorisés peuvent toujours le consulter. |

Modifier un panier `held` ou `transferred` renvoie HTTP 409 avec `type:"conflict"` et `code:"invalid_state_error"` dans Medusa 2.23.1. Les libellés internes comme `cart_held` ne sont pas des codes d’erreur HTTP stables. Pour une nouvelle tentative panier vers brouillon, consultez l’état de préparation.

<a id="common-formats-11"></a>
### Réessayer une demande

Recréer une entreprise, un panier ou une commande directe peut créer un doublon. Si une réponse est perdue, relisez la ressource avant d’en créer une autre. Un acheteur toujours autorisé dans la même entreprise peut finaliser un panier déjà commandé et retrouver sa commande existante. Un acheteur révoqué est refusé. Les droits et validations natives restent applicables ; cette nouvelle tentative ne crée pas une autre commande. Les demandes panier vers brouillon utilisent `idempotency_key`, comme indiqué ci-dessus.

<a id="common-mistakes"></a>
## Révoquer l’accès d’un acheteur

Désactiver le rattachement d’un acheteur lui retire l’accès aux paniers et commandes de l’entreprise dès sa prochaine requête, y compris aux ressources qu’il a créées. Une session client encore valide ne lui rend pas cet accès entreprise. L’historique d’achat de l’entreprise est conservé.

<a id="versioned-reference"></a>
## Contrat détaillé versionné

Utilisez ce guide bilingue pour choisir un parcours d’intégration et suivre les exemples. Pour chaque champ, export public et limite, ouvrez la référence anglaise correspondant à votre version installée : [Identité publiée Core 1.0.5](https://mantajs.com/releases/core/1.0.5/r2/distribution.json) · [Référence versionnée complète](https://mantajs.com/releases/core/1.0.5/r2/docs/index.md). Conservez les contrôles d’accès lorsque vous appelez les workflows Medusa.
