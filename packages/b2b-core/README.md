# Manta Core 1.0.2

`@mantajs/core` ajoute des comptes entreprise à Medusa. Une personne garde son compte Customer personnel et peut acheter pour plusieurs Companies. Les membres actifs d'une même Company partagent ses paniers et son historique. Prix, promotions, commandes, paiements, taxes et stocks restent dans les modules natifs Medusa.

Core convient lorsque le compte acheteur doit survivre aux changements de personnes : un collègue reprend un panier et l'entreprise conserve ses commandes après un départ. Le storefront choisit explicitement le contexte personnel ou Company ; aucun « compte entreprise actif » global ne fait basculer tous les onglets.

Commencer par [l’installation et la configuration](docs/installation.md), puis vérifier les [versions compatibles](docs/compatibility.md). La référence est disponible dans le package après installation.

## Prérequis

Une application Medusa fonctionnelle suffit pour installer Core. La version Medusa prise en charge est **2.23.1**. Pour créer et configurer cette application, suivez la documentation officielle Medusa : [installation](https://docs.medusajs.com/resources/create-medusa-app) et [configuration](https://docs.medusajs.com/learn/configurations/medusa-config).

## Installation depuis npm

Dans le dossier du backend Medusa :

```sh
npm install @mantajs/core@1.0.2
```

Ajouter cette entrée aux `plugins` existants de `medusa-config.ts`, en conservant la configuration de l’application :

```ts
plugins: [{ resolve: "@mantajs/core", options: {} }]
```

Le package livre modules, migrations, routes, workflows et pages Admin. Migrer puis construire et démarrer l’application :

```sh
npx medusa db:migrate
npx medusa build
npx medusa develop
```

Le storefront conserve ses écrans et se raccorde aux API B2B. L’Admin Medusa natif affiche les pages du Core ; **Dashboard 1.0.2 est facultatif** et organise ces mêmes pages. Pour des liens de paiement absolus, configurer `admin.storefrontUrl` et vérifier que l’application possède réellement la route de paiement. [Installation détaillée](docs/installation.md).

## Préparer la première commande

1. Dans Medusa, préparez une région et sa devise.
2. Ajoutez vos produits et variantes au catalogue, configurez leurs prix et leur stock, puis associez-les au canal de vente utilisé.
3. Configurez les options de livraison et les moyens de paiement de cette application.
4. Dans **Companies**, créez une entreprise avec la même devise et son adresse de facturation.
5. Dans **Buyers**, rattachez le Customer de l’acheteur à cette entreprise.
6. Depuis votre storefront raccordé aux API Company, ouvrez le panier de cette entreprise, ajoutez un produit, choisissez la livraison et le paiement, puis finalisez la commande. Le [parcours Store](docs/use-cases.md#première-ouverture-et-checkout-store) fournit les appels pour ce raccord.

La personne conserve aussi son compte Customer et ses achats personnels. L’entreprise conserve ses adresses et son historique lorsque ses membres changent. Les [API marchandes](docs/api.md) permettent également de créer une commande au nom d’une Company.

## Points de contrat

- Company ne porte ni `email` ni `phone` : l'e-mail de commande est explicite et le téléphone appartient à l'adresse/transaction. La finalisation exige les deux.
- CompanyGroups sont des audiences commerciales, sans hiérarchie mère-fille ni héritage de permissions.
- `GET /admin/orders` et `POST /admin/orders/export` deviennent B2C pour tous leurs consommateurs. Utiliser `/admin/b2b/orders` pour les commandes entreprise. Leurs détails et actions passent par `/admin/b2b/orders/:id` et `/admin/b2b/draft-orders/:id` ; les routes natives `/admin/orders/:id` et `/admin/draft-orders/:id` répondent 404 pour une commande ou un brouillon Company.
- `GET /admin/b2b/orders` et `GET /admin/b2b/companies/:company_id/orders` suivent le contrat de liste native `GET /admin/orders` : `fields` explicite ou `+`/`-`, filtres, `q`, tri et `count`. Ils ajoutent `company_id` sur la collection, `email` et `display_id`, bornent `limit` à 100 et ajoutent `b2b_context` et `company` à chaque commande. La limite par défaut devient celle du natif, 15.
- `GET /admin/b2b/draft-orders` et `GET /admin/b2b/draft-orders/:id` ajoutent aussi `b2b_context` et `company`. `company` garde le nom enregistré dans le snapshot ; la Company courante complète seulement un snapshot sans nom.
- `/admin/reservations` exclut les réservations des lignes de commandes entreprise. `/admin/b2b/reservations` reprend les handlers et validateurs natifs sur ces seules lignes attribuées ; les écritures exigent une commande confirmée et une mise à jour ne peut pas changer de ligne.
- Les primitives backend privilégiées ne remplacent pas l'autorisation de leur appelant. Préserver les contrôles des routes natives et des accès par ID.
- Le [guide des migrations](docs/operations.md) signale une suppression de colonnes dont le rollback ne restaure pas les valeurs. Sauvegarder et répéter avant toute base à conserver.

- Cart→Draft accepte un `customer_id` optionnel désignant un Buyer actif de la Company. Une opération partielle avec une Order déjà créée est refusée par HTTP409, avec état de préparation `needs_recovery` ; elle n’est pas finalisée automatiquement par un rejeu.

Lire [la référence](docs/index.md) avant d’étendre un parcours. Licence : [MIT](LICENSE), avec les notices natives conservées. Les [notes 1.0.2](docs/release.md) décrivent les changements et l’upgrade.

## Références avancées

[Parcours d’intégration](docs/integration-recipes.md) · [API HTTP](docs/api.md) · [Extensions](docs/extensions.md) · [Entrée agent](docs/agents.md) · [Migrations et exploitation](docs/operations.md) · [Adoption](docs/adoption.md).
