---
title: "Installer Dashboard"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/dashboard/installation/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/dashboard/installation.md"
---

# Installer Dashboard

Source: https://mantajs.com/fr/docs/dashboard/installation/

En tant que développeur de l’application, installez le package Dashboard facultatif et configurez Medusa pour construire son interface marchande. Conservez vos options Admin existantes, reconstruisez, puis connectez-vous pour vérifier la navigation entreprise ou mixte. Installez aussi Core si vous avez besoin des comptes entreprise.

<a id="requirements"></a>
## Prérequis

Vous avez besoin d’une application Medusa fonctionnelle. Si vous n’en avez pas encore, suivez le guide [Créer une application Medusa](https://docs.medusajs.com/resources/create-medusa-app). Vérifiez les [versions prises en charge](../compatibility.md) avant l’installation.

Dashboard fonctionne sans Core et utilise le menu Medusa habituel. Pour gérer des entreprises, installez d’abord Core : consultez le [démarrage rapide](../quickstart.md).

Utilisez la version Dashboard correspondant à votre version Core ; consultez la [compatibilité](../compatibility.md).

<a id="install"></a>
## 1. Installer Dashboard

Installez Dashboard pour sa navigation B2B ou mixte.

<a id="install-1"></a>
### Installer le package

```bash
npm install @mantajs/dashboard@1.0.4
```

<a id="or-edit-the-config-by-hand"></a>
## 2. Configurer l’Admin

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

<a id="build-and-start"></a>
## 3. Construire et démarrer

Construisez l’application, puis démarrez le serveur de développement :

```bash
npx medusa build
npx medusa develop
```

Ouvrez l’URL habituelle de votre Admin Medusa et connectez-vous. Avec Core installé, la section **B2B** donne accès aux pages entreprise. Sans Core, Dashboard utilise le menu Medusa habituel.

<a id="check"></a>
## 4. Vérifier l’installation

Avec Core installé, ouvrez **Settings → Commerce**. En **B2C and B2B** (le mode par défaut), la barre latérale affiche les sections B2C et B2B. En **B2B only**, seules les entrées d’achat B2B sont affichées. Le catalogue et le stock natifs restent partagés.

[Modes de commerce](commerce-modes.md)
