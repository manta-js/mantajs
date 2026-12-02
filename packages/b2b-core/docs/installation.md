# Installer Core1.0.0 depuis npm

[Référence](index.md) · [Compatibilité](compatibility.md) · [Exploitation](operations.md)

Cette édition est un candidat de diffusion pour Medusa **2.23.1**, UI **4.3.1** et React **19.3.1**. Le reçu de l’archive finale détermine sa qualification. Les instructions supposent une application Medusa existante, PostgreSQL de test, son `medusa-config.ts`, un User marchand et des données catalogue/région/canal/livraison. Le plugin ne crée pas ces ressources à votre place.

## Aligner l’hôte et installer

Conserver configuration et lockfile. La campagne utilise Node24.14.1/npm11.21.3 et TypeScript6.0.3 ; `engines.node` indique un minimum déclaré. Aligner tous les paquets natifs installés sur2.23.1, y compris les modules infrastructure et SDK utilisés par l’application. UI porte son propre numéro4.3.1. Ne pas utiliser `latest`, `--force` ou `--legacy-peer-deps`.

Depuis la racine de l’application, installer depuis npm :

```sh
npm install --save-dev --save-exact typescript@6.0.3 patch-package@8.0.1
npm install --strict-peer-deps @medusajs/framework@2.23.1 @medusajs/medusa@2.23.1 @medusajs/cli@2.23.1 @medusajs/admin-sdk@2.23.1 @medusajs/dashboard@2.23.1 @medusajs/draft-order@2.23.1 @medusajs/icons@2.23.1 @medusajs/ui@4.3.1 react@19.3.1 react-dom@19.3.1 react-router-dom@7.18.5 @mantajs/core@1.0.0
```

Conserver le lockfile produit par npm et son intégrité de registre. Si d’autres plugins sont requis, utiliser leurs versions publiées et compatibles dans la même résolution. Vérifier également les types React19 dans une application TypeScript et garder une seule identité React/React Query dans l’Admin. `npm ls --all` doit rester sans erreur ; un succès d’installation seul ne prouve pas tous les peers préexistants.

## Enregistrer le plugin

Ajouter cette entrée à `plugins` dans le `medusa-config.ts` existant, en préservant `projectConfig`, `modules` et les autres plugins :

```ts
plugins: [
  { resolve: "@mantajs/core", options: {} },
]
```

`options: {}` charge le Core de base. L’option `extensions` accepte un tableau de `B2BExtension` décrit dans [extensions](extensions.md). Le plugin ne sélectionne aucun portail privé, groupe initial ou rôle acheteur ; les politiques d’admission et providers appartiennent à l’application.

## Appliquer les deux patchs obligatoires

Le dossier `compat/` livre deux patchs actifs **exactement pour2.23.1** :

- `@medusajs+core-flows+2.23.1.patch` conserve le Customer de contexte de prix lors des changements de quantité et de livraison.
- `@medusajs+medusa+2.23.1.patch` corrige le workflow de suppression d’une action native de réception de retour.

Le profil d’expédition et son cache sont corrigés en amont2.23.1. Draft Order2.23.1 fournit ses assets : **aucun patch de restauration Draft** n’est nécessaire. Les jeux `compat/2.23.0/` et `compat/2.22.5/` sont historiques ; ne pas les copier ni renommer. Les hashes et licences sont dans [compat/README.md](../compat/README.md).

```sh
mkdir -p patches
cp node_modules/@mantajs/core/compat/*.patch patches/
npx patch-package
npm ls --all
```

Ajouter `patch-package` au `postinstall` de l’application, sans écraser ses autres actions. Si aucun script n’existe, l’entrée est :

```json
{"scripts":{"postinstall":"patch-package"}}
```

L’outil doit être disponible lors du déploiement même si les devDependencies sont normalement omises. Ne pas dupliquer les mêmes patchs fournis par un autre plugin. Toute autre version native exige comparaison, patch adapté et nouvelle qualification ; l’application d’un patch n’est pas une preuve de fonctionnement.

## Migrer, construire et démarrer

```sh
npx medusa db:migrate
npx medusa build
npx medusa develop
```

Le module `b2b_core`, ses migrations et ses links doivent être découverts. Les tables natives et Core doivent être colocalisées. Préparer l’index Search privé `b2b_company` et ses workers avec les outils natifs ; [exploitation](operations.md) décrit reindex et diagnostic. Les droits ne dépendent jamais d’un résultat Search éventuellement en retard.

Préparer les données synthétiques de la région/devise, canal, clé publiable, catalogue, stock, taxes et providers de test. Suivre ensuite le [quickstart](../README.md) et les [parcours Store](use-cases.md). Conserver le contexte Company par panier/URL/onglet ; le storefront n’est pas remplacé automatiquement.

## Admin natif et Dashboard facultatif

Le Core enregistre sous `/b2b` ses pages commandes, brouillons, Companies, Buyers, groupes, réservations, prix et promotions dans l’Admin Medusa natif. Ces pages possèdent leurs actions et appellent les API scoping du Core. **Dashboard1.0.0 est facultatif** : il organise la navigation des mêmes pages selon le mode B2B seul ou mixte. Ce menu ne donne aucun droit backend.

Les sources commerciales MIT embarquées conservent leur provenance Medusa2.22.5 ; le raccord Draft2.23.1 est suivi séparément. Le consommateur n’a pas à régénérer les snapshots du monorepo : l’archive fournit les assets compilés. [Compatibilité](compatibility.md).

## Liens storefront

Configurer `admin.storefrontUrl` sur une origine absolue pour les liens de paiement client, distincte de `admin.backendUrl` et des CORS Store. Avec le Dashboard, transmettre la même option via `withB2BDashboard`. Chaque application fournit son origine au build ; aucune URL marchande n’est intégrée à la distribution.

Sur l’hôte natif2.23.1, l’option omise est compilée comme chaîne vide : les liens restent relatifs. Un module Core chargé sans la constante utilise le repli natif localhost:8000. Aucun de ces défauts ne prouve qu’une page de paiement existe ; configurer explicitement l’origine de production et vérifier sa route réelle.

## Profil Enterprise/RBAC distinct

Si le module RBAC optionnel est activé, la migration embarquée `create-b2b-policies` crée huit policies CRUD pour `b2b_company` et `b2b_company_group`, sans rôle ni affectation utilisateur. Sans ce module, elle ne fait rien. Si RBAC est ajouté après les migrations Core :

```sh
npx medusa exec ./node_modules/@mantajs/core/.medusa/server/src/migration-scripts/create-b2b-policies.js
```

Affecter les policies via les mécanismes natifs et vérifier les utilisateurs permis/refusés. L’augmentation TypeScript est disponible avec `import "@mantajs/core/types/rbac"`. Le profil sous licence reste à qualifier séparément ; le Dashboard communautaire ne le prend pas en charge.

## Upgrade et retrait

Sauvegarder et répéter l’upgrade sur une copie isolée selon [notes1.0.0](release.md) et [migrations](operations.md). Des migrations historiques retirent des colonnes et leur rollback ne restaure pas leurs valeurs. Rapprocher checkouts et préparations partielles avant bascule ; aucun sweeper de réparation n’est fourni.

Pour retirer le plugin, arrêter les écritures, sauvegarder/exporter attributions et journaux, puis remplacer les protections de leurs appelants avant de retirer `plugins`. Les Orders natives ne disparaissent pas : l’application doit définir leur lecture et leurs droits sans Core. Ne retirer les patchs qu’après examen de tous leurs consommateurs. Désinstaller le paquet ou supprimer ses tables n’est pas un rollback des opérations natives.
