---
title: "Démarrage rapide"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/quickstart/published-packages/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/quickstart.md"
---

# Démarrage rapide

Source: https://mantajs.com/fr/docs/quickstart/published-packages/

Installez Core dans votre application Medusa, ajoutez éventuellement Dashboard, puis créez une entreprise, autorisez un acheteur et passez une première commande dans l’Admin marchand.

<a id="before-you-start"></a>
## Avant de commencer

Vous avez besoin d’une application Medusa fonctionnelle. Si vous n’en avez pas encore, suivez le guide [Créer une application Medusa](https://docs.medusajs.com/resources/create-medusa-app). Vérifiez les [versions prises en charge](../compatibility.md) avant l’installation.

<a id="1-install-core"></a>
## 1. Installer Core

<a id="1-install-core-0"></a>
### Installer le package

Dans le dossier de votre application Medusa, exécutez :

```bash
npm install @mantajs/core@1.0.5
```

<a id="1-install-core-3"></a>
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

<a id="1-install-core-6"></a>
### Exécuter les migrations

Avant la première migration d’une base existante, sauvegardez-la, restaurez-la en isolation et testez la migration sur cette copie. Conservez la configuration de l’application et ses autres plugins.

Créez les tables de base de données de Core et ses liens de modules (les relations entre ses objets et les objets natifs Medusa) :

```bash
npx medusa db:migrate
```

Core fournit l’index privé `b2b_company` pour l’annuaire entreprises. Medusa 2.23.1 active PostgreSQL Search par défaut : `db:migrate` crée l’index, puis le démarrage shared/worker le peuple en arrière-plan. Aucune configuration propre à Core ni script de réindexation de première installation n’est nécessaire. Conservez Search actif et contrôlez les erreurs d’initialisation ; le désactiver rend l’annuaire indisponible. Cet index Admin privé ne doit pas être exposé au Store.

<a id="2-install-dashboard"></a>
## 2. Installer Dashboard (facultatif)

Dashboard est facultatif : les pages entreprise de Core fonctionnent aussi dans l’Admin Medusa natif. Installez Dashboard pour sa navigation B2B ou mixte.

<a id="2-install-dashboard-1"></a>
### Installer le package

```bash
npm install @mantajs/dashboard@1.0.4
```

<a id="2-install-dashboard-3"></a>
### Configurer l’Admin

Importez `withB2BDashboard` dans `medusa-config.ts`. Cette fonction de configuration reçoit vos options `admin` existantes et sélectionne Manta Dashboard pour la construction. Passez-lui ces options dans `defineConfig`, en conservant une éventuelle fonction Vite, `backendUrl` et `storefrontUrl`. Si la propriété `admin` n’existe pas, ajoutez `admin: withB2BDashboard({})`.

medusa-config.ts

```typescript
// medusa-config.ts
import { defineConfig } from "@medusajs/framework/utils"
import { withB2BDashboard } from "@mantajs/dashboard/config"

module.exports = defineConfig({
  // Keep your existing application configuration and plugins here.
  admin: withB2BDashboard({
    // Keep your existing admin options here.
  }),
})
```

Dashboard remplace l’Admin lors du build. Ne l’ajoutez pas à `plugins` ; il n’ajoute aucune migration de base de données.

Utilisez la version Dashboard correspondant à votre version Core ; consultez la [compatibilité](../compatibility.md).

<a id="3-build-and-start"></a>
## 3. Construire et démarrer

Construisez l’application, puis démarrez le serveur de développement :

```bash
npx medusa build
npx medusa develop
```

Ouvrez l’URL habituelle de votre Admin Medusa (`http://localhost:9000/app` pour une installation locale par défaut) et connectez-vous. Les pages entreprise de Core, comme **Companies**, apparaissent dans le menu de l’Admin. Dashboard organise ces entrées selon le mode de commerce.

<a id="4-first-company-order"></a>
## 4. Première commande entreprise

Votre boutique doit disposer des réglages habituels de Medusa : une région et sa devise, un canal de vente, des produits avec prix et stock, la livraison et le paiement. Si nécessaire, consultez le [guide utilisateur Medusa](https://docs.medusajs.com/user-guide).

Dans l’Admin natif par défaut sans Dashboard, la création de produit présente une [limite d’accessibilité](../core/compatibility.md) ; la création au pointeur reste possible.

> Ces captures utilisent la navigation B2B de Dashboard. Sans Dashboard, ouvrez l’entrée Companies propre à Core dans l’Admin natif.

![Liste Companies sans filtre montrant Company A et Company B, avec la colonne Employees et le bouton Create company.](https://mantajs.com/docs/images/core-companies-1.0.3-dashboard.png)

Annuaire Companies avec les données synthétiques Company A et Company B. Manta Core 1.0.3 et Dashboard 1.0.3 sur Medusa 2.23.1. La liste conserve sa colonne **Employees**.

1. Ouvrez l’entrée **Companies** de Core dans l’Admin, puis créez une entreprise avec son adresse de facturation et sa devise. Choisissez la devise d’une région existante. Avec Dashboard, entreprises figure dans la navigation B2B.
2. Dans la fiche entreprise, ouvrez **Buyers**, puis **Add existing customers**. Recherchez et sélectionnez le client qui possède déjà un compte boutique. Cette action ajoute son rattachement d’acheteur à l’entreprise.
3. Ouvrez l’entrée **Draft Orders** de Core et créez un brouillon pour cette entreprise. Avec Dashboard, les brouillons se trouvent sous **Orders** B2B. Choisissez une région dans la devise de l’entreprise et un canal de vente, ajoutez une variante disponible avec son prix, puis sélectionnez la livraison.
4. Renseignez un e-mail de contact et un téléphone de livraison, puis convertissez le brouillon en commande. Ouvrez la commande et vérifiez son entreprise et ses totaux. Poursuivez avec les étapes de paiement et d’expédition habituelles de Medusa.

**Create buyer** crée un contact invité, pas une connexion boutique ni une invitation. Pour autoriser un compte boutique existant, utilisez **Add existing customers**. Une inscription ultérieure avec le même e-mail ne transfère pas automatiquement le rattachement du contact invité.

![Fiche Company A avec Buyers, Create buyer, Add existing customers, un acheteur enregistré et une adresse de livraison partagée.](https://mantajs.com/docs/images/core-company-buyers-1.0.3-dashboard.png)

Company A avec la carte **Buyers** et ses actions **Create buyer** et **Add existing customers**. Manta Core 1.0.3 et Dashboard 1.0.3 sur Medusa 2.23.1 ; données synthétiques.

La colonne **Account** reprend `has_account` natif : **Registered** pour true, **No store account** pour false, et — si la donnée est absente. Créer un contact invité ne crée pas d’identifiants de connexion. Le rattachement se gère depuis cette fiche entreprise, sans widget d’appartenance distinct sur le profil client.

<a id="5-choose-your-commerce-mode"></a>
## Si vous avez installé Dashboard : choisir le mode de commerce

Avec Manta Dashboard installé, ouvrez **Settings → Commerce**. Choisissez **B2C and B2B** pour le commerce personnel et entreprise, ou **B2B only** pour les achats entreprise uniquement. Les deux modes utilisent le même catalogue, le même stock, les mêmes taxes et les mêmes expéditions Medusa. Core enregistre le mode ; Dashboard l’utilise pour organiser la navigation.

Le mode change la navigation Admin et les accès de la boutique : `b2b_only` ferme le catalogue public natif et les achats personnels en conservant la connexion, l’inscription, l’admission et les invitations. Les achats entreprise exigent toujours un rattachement acheteur actif. Voir [Modes de commerce](../dashboard/commerce-modes.md).

<a id="next"></a>
## Ensuite

[Comprendre les entreprises et les acheteurs](../core/concepts.md)

[Raccorder votre boutique avec l’API Core](../core/api.md)

[Configurer les modes de commerce de Dashboard](../dashboard/commerce-modes.md)

<a id="build-with-agents"></a>
## Développer avec l’IA

Connectez votre assistant de développement au MCP Manta pour consulter la documentation pendant que vous développez. Il retrouve les guides d’installation, les API et les exemples utiles à votre intégration.

Dans les paramètres MCP de votre assistant, ajoutez un serveur HTTP nommé `manta` avec cette URL :

MCP Manta

```text
https://mantajs.com/mcp
```

Une fois connecté, demandez-lui par exemple :

« Aide-moi à installer Manta Core dans mon application Medusa en suivant la documentation Manta. »
