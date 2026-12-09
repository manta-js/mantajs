---
title: "Personnaliser Core"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/core/extending/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/core/extending.md"
---

# Personnaliser Core

Source: https://mantajs.com/fr/docs/core/extending/

Ajoutez les règles d’achat propres à votre application, créez des commandes entreprise depuis votre backend ou synchronisez les changements avec un autre système. Choisissez un point d’extension ci-dessous et suivez son exemple, avec les contrôles d’autorisation de l’appelant.

<a id="entry-points"></a>
## Choisir une personnalisation

| Besoin | À utiliser |
| --- | --- |
| Contrôler la création d’entreprise ou l’activation d’un acheteur | `validateRegistration` pour la création d’entreprise depuis la boutique ; `validateBuyerGrant` pour l’activation d’un acheteur dans l’Admin. |
| Refuser un achat avec votre règle | L’extension `validatePurchase`. Elle peut uniquement refuser. |
| Ajouter un attribut de prix ou de promotion | `commercialContext`, avec ses `commercial_keys` déclarées. Il s’exécute aussi en B2C : ne retournez les avantages entreprise que si `input.commerce_type === "b2b"`. |
| Créer une commande ou un brouillon de commande depuis le backend | `createCompanyOrderWorkflow`, `createCompanyDraftOrderWorkflow` depuis `@mantajs/core/workflows`. |
| Protéger votre propre route Store | Les helpers `requireCompany`, `requireCart`, `readCompanyOrder`. |
| Synchroniser les entreprises ou les acheteurs avec un autre système | Un subscriber Medusa associé à l’événement Core correspondant. Utilisez `event_id` pour éviter de traiter deux fois le même événement. |

<a id="register-an-extension"></a>
## Déclarer une extension

Une extension est du code de votre application que Core appelle à une étape documentée. Déclarez vos validateurs facultatifs (des fonctions qui peuvent refuser une opération) et vos contributions au contexte commercial avec l’option extensions. Consultez la [référence des extensions Core](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/extensions.md).

Les validateurs peuvent refuser une opération en levant une erreur. commercialContext fournit des attributs aux règles de prix et de promotion Medusa ; il n’accorde aucun accès. Les validateurs peuvent être appelés plusieurs fois : gardez-les sans effet de bord, sans écriture de données, envoi d’e-mail ni action externe. Les appels CRUD directs aux services (création, lecture, modification et suppression) sont des opérations backend privilégiées et ne déclenchent pas ces validateurs.

<a id="register-an-extension-2"></a>
### Exemple : désactiver la création d’entreprise depuis la boutique

Pour un portail où votre équipe crée les entreprises dans l’Admin, ce validateur refuse leur création publique depuis la boutique.

src/b2b/manual-registration.ts

```typescript
import type { B2BExtension } from "@mantajs/core/extensions"

export const manualRegistration: B2BExtension = {
  id: "app.manual-registration",
  validateRegistration() {
    throw new Error("Company registration is managed by our team")
  },
}
```

Importez le validateur dans `medusa-config.ts` et ajoutez-le au tableau `options.extensions` de Core dans votre configuration `plugins` existante :

medusa-config.ts

```typescript
import { manualRegistration } from "./src/b2b/manual-registration"

// Inside defineConfig({ ... }), keep your other plugins and options.
plugins: [
  {
    resolve: "@mantajs/core",
    options: { extensions: [manualRegistration] },
  },
],
```

<a id="company-orders-and-drafts"></a>
## Créer des commandes et brouillons entreprise

Utilisez `createCompanyOrderWorkflow` ou `createCompanyDraftOrderWorkflow` depuis `@mantajs/core/workflows` dans votre backend. Pour un panier existant, `prepareCompanyCartDraftWorkflow` peut le copier ou le transférer vers un brouillon de commande. Le mode `transfer` bloque les modifications des acheteurs (état `transferred`). Il ne transfère pas une commande existante.

Une préparation interrompue peut passer à l’état `needs_recovery` ; aucune réparation automatique n’est fournie. Consultez la [référence des extensions Core](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/extensions.md) pour les entrées et le comportement de reprise.

<a id="authorize-backend-calls"></a>
## Autoriser les appels backend

Authentifiez et autorisez l’appelant avant d’utiliser les workflows backend. Transmettez à `requireCompany` et `requireCart` l’identifiant du client issu de l’authentification, jamais un identifiant fourni dans le corps de la requête. Query et les services CRUD générés ne contrôlent pas l’accès de l’appelant.

Appliquez les règles d’accès aux listes, aux détails, aux écritures et aux exports. `readCompanyOrder` sans identifiant client est réservé à un appelant backend déjà autorisé.

<a id="events-and-hooks"></a>
## Événements et subscribers

Un subscriber est une fonction backend appelée lorsqu’un événement survient. Créez un [subscriber Medusa](https://docs.medusajs.com/learn/fundamentals/events-and-subscribers) dans src/subscribers pour synchroniser les modifications des entreprises et des acheteurs avec votre CRM ou un autre service. Core émet également b2b.order.placed après avoir lié une commande à son entreprise. Utilisez event_id pour éviter de traiter deux fois le même événement.

Un événement peut être reçu plusieurs fois, et sa livraison n’est pas garantie après un arrêt brutal. Si votre synchronisation doit récupérer les changements manqués, prévoyez un rapprochement avec les données enregistrées dans Core.

La [référence des extensions Core](https://github.com/manta-js/mantajs/blob/main/packages/core/docs/extensions.md) détaille les événements, leurs données, leurs limites transactionnelles et les extensions Core disponibles.

<a id="versioned-reference"></a>
## Contrat détaillé versionné

Utilisez ce guide bilingue pour choisir un parcours d’intégration et suivre les exemples. Pour chaque champ, export public et limite, ouvrez la référence anglaise correspondant à votre version installée : [Identité publiée Core 1.0.5](https://mantajs.com/releases/core/1.0.5/r2/distribution.json) · [Référence versionnée complète](https://mantajs.com/releases/core/1.0.5/r2/docs/index.md). Conservez les contrôles d’accès lorsque vous appelez les workflows Medusa.
