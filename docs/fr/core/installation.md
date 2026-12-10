---
title: "Installer Core"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/core/installation/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/core/installation.md"
---

# Installer Core

Source: https://mantajs.com/fr/docs/core/installation/

En tant que développeur de l’application, installez et déclarez Core dans votre backend Medusa existant. Exécutez ses migrations de base de données, vérifiez l’apparition des pages entreprise dans l’Admin marchand, puis suivez le parcours de première commande ou raccordez la boutique côté client.

<a id="requirements"></a>
## Prérequis

Vous avez besoin d’une application Medusa fonctionnelle. Si vous n’en avez pas encore, suivez le guide [Créer une application Medusa](https://docs.medusajs.com/resources/create-medusa-app). Vérifiez les [versions prises en charge](../compatibility.md) avant l’installation.

<a id="install"></a>
## 1. Installer et déclarer Core

<a id="install-0"></a>
### Installer le package

Dans le dossier de votre application Medusa, exécutez :

```bash
npm install @mantajs/core@1.0.5
```

<a id="install-3"></a>
### Déclarer Core

Dans `medusa-config.ts`, ajoutez Core au tableau `plugins` de `defineConfig`. Créez ce tableau si nécessaire et conservez les autres entrées. Core ne demande aucune option obligatoire. L’extrait ci-dessous montre son emplacement ; intégrez-le à votre configuration existante.

medusa-config.ts

```typescript
// medusa-config.ts
import { defineConfig } from "@medusajs/framework/utils"

module.exports = defineConfig({
  // Keep your existing application configuration here.
  plugins: [
    // Keep your other plugins here.
    { resolve: "@mantajs/core", options: {} },
  ],
})
```

<a id="install-6"></a>
### Exécuter les migrations

Avant la première migration d’une base existante, sauvegardez-la, restaurez-la en isolation et testez la migration sur cette copie. Conservez la configuration de l’application et ses autres plugins.

Créez les tables de base de données de Core et ses liens de modules (les relations entre ses objets et les objets natifs Medusa) :

```bash
npx medusa db:migrate
```

Core fournit l’index privé `b2b_company` pour l’annuaire entreprises. Medusa 2.23.1 active PostgreSQL Search par défaut : `db:migrate` crée l’index, puis le démarrage shared/worker le peuple en arrière-plan. Aucune configuration propre à Core ni script de réindexation de première installation n’est nécessaire. Conservez Search actif et contrôlez les erreurs d’initialisation ; le désactiver rend l’annuaire indisponible. Cet index Admin privé ne doit pas être exposé au Store.

<a id="build-and-start"></a>
## 2. Construire et démarrer

Construisez l’application, puis démarrez le serveur de développement :

```bash
npx medusa build
npx medusa develop
```

Ouvrez l’URL habituelle de votre Admin Medusa (`http://localhost:9000/app` pour une installation locale par défaut) et connectez-vous. Les pages entreprise de Core, comme **Companies**, apparaissent dans le menu de l’Admin. Dashboard organise ces entrées selon le mode de commerce.

<a id="native-admin"></a>
## Ce qui change dans l’Admin Medusa

Les pages entreprise de Core, comme **Companies**, apparaissent dans le menu de l’Admin. Dashboard organise ces entrées selon le mode de commerce. Les listes et exports natifs de commandes affichent les achats personnels ; utilisez les entrées de commandes entreprise de Core pour les achats professionnels.

[Changements sur les routes natives Medusa](api.md#what-changes-on-medusa-s-routes)

[Utiliser Manta Dashboard (facultatif)](../dashboard/installation.md)

<a id="your-first-company-order"></a>
## Créer votre première commande entreprise

Le démarrage rapide vous accompagne pour créer une entreprise, ajouter un acheteur et passer sa première commande.

[Suivre le parcours de première commande entreprise](../quickstart/published-packages.md#4-first-company-order)

<a id="connect-your-storefront"></a>
## Raccorder votre boutique

Dans votre boutique, permettez au client connecté de choisir une entreprise à laquelle il est rattaché. Utilisez les routes entreprise de Core pour créer et gérer le panier de cette entreprise ; le serveur vérifie que le client y est acheteur actif. Conservez les routes Store natives de Medusa pour les achats personnels.

[API Store : paniers et commandes entreprise](api.md#store-routes)
