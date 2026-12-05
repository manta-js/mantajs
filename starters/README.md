# Cinq recettes B2B pour Medusa 2.22.2

Le domaine Company appartient à `@mantajs/core`. Ces applications définissent les parcours d’achat ; elles n’ajoutent pas un moteur de rôles au Core. Le contrat initial est dans `docs/b2b-core/starters.md`, les parcours réalisés et les distributions sont décrits dans `docs/b2b-guide/starters-live.md`.

| Identifiant | Parcours |
|---|---|
| `company-shop` | Public, invité, personnel et plusieurs entreprises au tarif public. |
| `reseller-portal` | Portail privé, plusieurs entreprises agréées, tarif et référence publique. |
| `retail-reseller` | Retail et revendeurs ; deux canaux de distribution. |
| `professional-supplier` | Compte professionnel automatiquement entreprise ; grilles, quantités et devis. |
| `complete-commerce` | Personnel, entreprise ordinaire et entreprise revendeuse dans la même boutique. |

Une distribution générée installe la suite : le Core et le dashboard B2B `@mantajs/dashboard`. Construire les deux avant de générer :

```sh
npm run build:plugin
npm run build -w @mantajs/dashboard
node scripts/create-b2b-starter.mjs company-shop /chemin/vers/un-dossier-neuf
```

Pour le fournisseur avec devis, construire également les trois extensions déjà présentes :

```sh
npm run build -w @b2b/bank-transfer
npm run build -w @b2b/company-payment-options
node scripts/create-b2b-starter.mjs professional-supplier /chemin/vers/un-autre-dossier-neuf
```

Le dashboard n’est pas un plugin backend : il n’apparaît pas dans `plugins`. Le `medusa-config.ts` généré enveloppe les options `admin` par `withB2BDashboard` de `@mantajs/dashboard/config`, qui remplace le bundle du dashboard natif quand l’Admin est construit (`STARTER_ADMIN=true`). Les extensions Admin des plugins restent chargées. Le générateur refuse de continuer si `packages/dashboard/dist` est absent ou, en appel programmatique avec `packs`, si l’archive `@mantajs/dashboard` manque ; il ne revient jamais silencieusement au dashboard natif.

Pour une distribution avec l’Admin natif de Medusa, sans le dashboard B2B (Core seul, baseline native, harnais de mise à jour) :

```sh
node scripts/create-b2b-starter.mjs company-shop /chemin/vers/un-dossier-neuf --native-admin
```

En JavaScript, l’option équivalente est `createStarter(id, destination, { dashboard: false })`. Le laboratoire local (`lab/`) l’utilise : il qualifie les plugins backend avec l’Admin désactivé et son instantané exclut les `dist/`.

Le générateur livre des sources ordinaires, les archives compilées des plugins et du dashboard dans `vendor/`, les patchs natifs et un README d’installation. Une distribution ne dépend pas des liens de workspaces pour fonctionner. `shared/` est la source commune aux cinq distributions ; ce n’est pas un service nécessaire à leur exécution.

Dans les distributions proposées au téléchargement, `package-lock.json` provient de l’installation indépendante. Le seed utilise des données synthétiques, un paiement manuel et une configuration fiscale neutre. Il refuse une base hors du nom local prévu. Aucun accès PALAS n’est utilisé.

Les contrôles du Core protègent les ressources Company. Les conventions de recette sont dans `shared/backend/src/lib/starter.ts` : admission au portail privé, choix du canal, interdiction du contexte personnel pour le compte artisan et refus d’un achat professionnel sans tarif. L’API des prix publics de référence vérifie également l’appartenance courante.

Le storefront conserve ses sessions par distribution et par onglet. Deux starters hébergés sous un même domaine ne partagent pas leurs jetons ni leurs sélections d’entreprise.

Les scripts `setup-b2b-starters.mjs`, `install-b2b-starters.mjs`, `qualify-b2b-starters.mjs` et `build-b2b-starter-distributions.mjs` pilotent les cinq environnements synthétiques de qualification du dépôt. Ils ne constituent pas une procédure de migration d’une boutique existante. Voir les reçus dans `artifacts/starters/` et le rapport `docs/VERIFICATION-B2B-STARTERS.md`.
