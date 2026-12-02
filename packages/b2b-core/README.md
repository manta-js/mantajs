# Manta Core 1.0.0

`@mantajs/core` ajoute des comptes entreprise à Medusa. Une personne garde son compte Customer personnel et peut acheter pour plusieurs Companies. Les membres actifs d'une même Company partagent ses paniers et son historique. Prix, promotions, commandes, paiements, taxes et stocks restent dans les modules natifs Medusa.

Core convient lorsque le compte acheteur doit survivre aux changements de personnes : un collègue reprend un panier et l'entreprise conserve ses commandes après un départ. Le storefront choisit explicitement le contexte personnel ou Company ; aucun « compte entreprise actif » global ne fait basculer tous les onglets.

Commencer par [l’installation et la configuration](docs/installation.md), puis vérifier les [versions compatibles](docs/compatibility.md). La référence est disponible dans le package après installation.

## État et prérequis

Version **1.0.0** pour **Medusa 2.23.1**, **UI 4.3.1** et **React 19.3.1**. La toolchain vérifiée est **Node 24.14.1** et **npm 11.21.3**. Conserver les versions natives alignées et consulter les [prérequis de compatibilité](docs/compatibility.md).

Prévoir Node compatible avec `engines.node`, une application Medusa configurée, PostgreSQL jetable pour le premier essai, un utilisateur Admin, un Customer authentifiable, une région, un canal de vente, une clé publiable couvrant ce canal, une variante vendable avec stock et une option de livraison disponible. Le plugin ne crée pas ces données métier. Les providers sont choisis par l'application.

## Installation depuis npm

Dans la racine d'une application Medusa dont les dépendances sont alignées, installer la version exacte depuis npm. La distribution publique utilise exclusivement le registre npm, sans téléchargement d'archive depuis le site.

```sh
npm install --save-dev --save-exact patch-package@8.0.1 typescript@6.0.3
npm install --strict-peer-deps @mantajs/core@1.0.0 @medusajs/draft-order@2.23.1
```

Ajouter cette entrée aux `plugins` existants de `medusa-config.ts`, en conservant `projectConfig` et `modules` de l'application :

```ts
plugins: [{ resolve: "@mantajs/core", options: {} }]
```

Le package livre modules, migrations, routes, hooks et pages Admin. Appliquer les **deux patchs natifs 2.23.1 obligatoires** avant le premier build :

```sh
mkdir -p patches
cp node_modules/@mantajs/core/compat/*.patch patches/
npx patch-package
```

Conserver `patch-package` dans le script `postinstall` de l’application, en préservant ses autres actions. L’outil doit aussi être disponible lors du déploiement. Aucun patch de restauration Draft n’est nécessaire sur 2.23.1. Vérifier ensuite les dépendances, migrer la base de test et démarrer :

```sh
npm ls --all
npx medusa db:migrate
npx medusa build
npx medusa develop
```

Le storefront conserve ses écrans et se raccorde aux API B2B. L’Admin Medusa natif affiche les pages du Core ; **Dashboard 1.0.0 est facultatif** et organise ces mêmes pages. Pour des liens de paiement absolus, configurer `admin.storefrontUrl` et vérifier que l’application possède réellement la route de paiement. [Installation détaillée](docs/installation.md).

## Premier compte et première commande

Exécuter ce JavaScript depuis un terminal Node, jamais depuis le navigateur pour les routes Admin. Fournir l'URL du backend de test et un token User Admin obtenu par l'authentification native. `CUSTOMER_ID`, `REGION_ID`, `SALES_CHANNEL_ID` et `VARIANT_ID` viennent de l'application ; ils ne sont pas créés par cet exemple. Ne pas copier les credentials d'une autre installation.

```js
const base = process.env.MEDUSA_BACKEND_URL;
const token = process.env.MEDUSA_ADMIN_TOKEN;
const customerId = process.env.CUSTOMER_ID;
const regionId = process.env.REGION_ID;
const salesChannelId = process.env.SALES_CHANNEL_ID;
const variantId = process.env.VARIANT_ID;
if ([base, token, customerId, regionId, salesChannelId, variantId].some((v) => !v)) {
  throw new Error("Set backend URL, Admin token and application resource IDs");
}
async function admin(path, data) {
  const response = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(data),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(payload));
  return payload;
}
const { company } = await admin("/admin/b2b/companies", {
  name: "Atelier Exemple", slug: "atelier-exemple", currency_code: "eur",
  billing_address: {
    label: "Siège", first_name: "Alice", last_name: "Exemple",
    company: "Atelier Exemple", address_1: "10 rue Exemple",
    city: "Lyon", postal_code: "69001", country_code: "fr", phone: "+33000000000",
  },
});
await admin(`/admin/b2b/companies/${company.id}/buyers`, {
  customer_id: customerId,
});
const { order } = await admin("/admin/b2b/orders", {
  company_id: company.id,
  region_id: regionId,
  sales_channel_id: salesChannelId,
  email: "reception@example.test",
  shipping_phone: "+33000000000",
  items: [{ variant_id: variantId, quantity: 1 }],
});
console.log({ company_id: company.id, order_id: order.id });
```

La région doit utiliser l'euro, et la variante être disponible dans le canal. La facturation sert de livraison initiale lorsqu'aucune livraison n'existe. Cette création marchande ne constitue pas un encaissement ni un checkout Store ; paiement et fulfillment continuent par leurs opérations natives. Le [parcours Store](docs/use-cases.md) détaille catalogue, panier, livraison, paiement et finalisation.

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

Lire [la référence](docs/index.md) avant d’étendre un parcours. Licence : [MIT](LICENSE), avec les notices natives conservées. Les [notes 1.0.0](docs/release.md) décrivent les changements et l’upgrade.

## Références avancées

[Parcours d’intégration](docs/integration-recipes.md) · [API HTTP](docs/api.md) · [Extensions](docs/extensions.md) · [Entrée agent](docs/agents.md) · [Migrations et exploitation](docs/operations.md) · [Adoption](docs/adoption.md).
