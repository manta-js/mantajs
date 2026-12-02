# Installer Core 1.0.1

[Référence](index.md) · [Compatibilité](compatibility.md) · [Exploitation](operations.md)

Partez d’une application Medusa **2.23.1** avec PostgreSQL et la configuration habituelle de base de données, d’authentification et de providers. Conservez son `medusa-config.ts` et les versions natives alignées ; la [compatibilité](compatibility.md) détaille les dépendances.

## Installer et déclarer Core

Depuis le dossier du backend :

```sh
npm install @mantajs/core@1.0.1
```

Ajoutez cette entrée au tableau `plugins` de `defineConfig` dans `medusa-config.ts`. Si ce tableau n’existe pas, créez-le. Conservez les autres plugins, modules, providers et options de l’application :

```ts
plugins: [
  { resolve: "@mantajs/core", options: {} },
]
```

Aucune option Core n’est nécessaire pour commencer. Le package fournit les modules, migrations, routes et pages Admin.

## Migrer et démarrer

```sh
npx medusa db:migrate
npx medusa build
npx medusa develop
```

Ouvrez l’Admin et connectez-vous avec un compte marchand User. Les pages Company du Core sont disponibles dans l’Admin Medusa natif. Le storefront reste celui de votre application.

## Créer la première entreprise

1. Ouvrez **Companies** dans l’espace B2B et créez une entreprise avec sa devise et son adresse de facturation.
2. Dans **Buyers**, rattachez un Customer existant. Le Customer représente la personne ; le Buyer représente son appartenance à cette entreprise.
3. Préparez le catalogue, les prix et les ressources natives nécessaires à votre première commande : région, canal de vente, stock et providers. Suivez les [parcours d’usage](use-cases.md) et les [contrats d’API](api.md) pour le raccord du storefront.

**Dashboard 1.0.1 est facultatif.** Il organise la navigation des mêmes pages pour le B2B seul ou le commerce mixte. Suivez son guide d’installation pour envelopper les options `admin` existantes avec `withB2BDashboard` ; il ne s’ajoute pas au tableau `plugins` et n’ajoute aucune migration.

## Configuration et évolution

- Configurez `admin.storefrontUrl` avec l’origine du storefront pour les liens de paiement client, puis vérifiez que la route cible existe. Conservez cette option si vous utilisez Dashboard.
- Consultez [exploitation](operations.md) pour la recherche, les workers, les migrations et la reprise d’une opération interrompue. Avant une mise à jour, sauvegardez la base et consultez les [notes de version](release.md) ; certains anciens rollbacks ne restaurent pas les données supprimées.
- Consultez [extensions](extensions.md) pour personnaliser les comportements et [compatibilité](compatibility.md) pour les limites de composition et les notices des sources embarquées.

## Référence Enterprise/RBAC

Ce profil sous licence demande une qualification distincte et n’est pas pris en charge par Dashboard communautaire. Si le module RBAC optionnel est présent, la migration `create-b2b-policies` crée huit policies CRUD pour `b2b_company` et `b2b_company_group`, sans rôle ni affectation utilisateur ; sans RBAC, elle ne fait rien. Si RBAC est ajouté après les migrations Core :

```sh
npx medusa exec ./node_modules/@mantajs/core/.medusa/server/src/migration-scripts/create-b2b-policies.js
```

Affectez les policies par les mécanismes natifs et vérifiez les accès permis et refusés. L’augmentation de types et ses limites sont décrites dans [extensions](extensions.md).
