# Étendre la négociation backend du Core

[Référence](index.md) · [Sécurité](security.md) · [Confirmation](reference.md#commercial-writes-and-confirmation-commit)

Le point d'entrée public est `@mantajs/core/negotiation`. Il est utilisable par un plugin backend sans installer Quotation ou Sales Proposals. Son import ne crée aucun écran ni rôle. Les services CRUD et helpers techniques restent réservés au backend de confiance ; une capacité enregistrée ne donne jamais des droits à l'acteur.

## Activer son propre usage

Dans un loader backend exécuté après l'enregistrement des modules, enregistrer une seule fois la capacité :

```ts
import { registerNegotiationFeature } from "@mantajs/core/negotiation"

registerNegotiationFeature(container, {
  id: "custom-sales-process",
  origins: ["merchant"],
})
```

Les IDs commencent par une lettre minuscule, puis acceptent lettres minuscules, chiffres et tirets, pour une longueur maximale de 64. `origins` est non vide et ne contient que `customer` ou `merchant`. Les objets utilisant les IDs réservés `quotation` ou `sales-proposals`, les configurations invalides et les doublons échouent au démarrage. La configuration est copiée et figée sur la même instance de service. Les deux chaînes `"quotation"` et `"sales-proposals"` restent le contrat d'activation des plugins officiels. `negotiationFeatures(container)` indique les origines actives ; `assertNegotiationOrigin(container, origin)` refuse une origine indisponible.

Cette activation réutilise le modèle commercial et ses statuts existants ; elle ne permet pas de définir une machine à états arbitraire. Le plugin appelant possède ses routes, son workflow et son interface. Il doit authentifier l'acteur, vérifier ses permissions et son contexte Company avant chaque opération. Pour un Customer :

```ts
import { requireCompany } from "@mantajs/core/workflows"

// authenticatedCustomerId provient de la session native vérifiée, jamais du corps HTTP.
await requireCompany(container, companyId, authenticatedCustomerId)
```

Un User marchand ou un système doit aussi avoir été autorisé par l'application ; omettre le Customer n'est pas un raccourci d'autorisation.

## Surface publique

| Export | Contrat |
| --- | --- |
| `registerNegotiationFeature`, `negotiationFeatures`, `assertNegotiationOrigin` | Activation backend et refus d'une origine absente ; aucune ACL. |
| `NegotiationFeature`, `NegotiationOrigin` | Types d'enregistrement et des origines, définis par les déclarations livrées. |
| `confirmProposition`, `ConfirmPropositionInput` | Façade de confirmation sécurisée ; préparer les paiements selon le contrat financier, sous `withPropositionLease`. |
| `withPropositionLease` | Exclusion backend pour une mutation négociée ; ne remplace pas l'autorisation Company. |
| `generatePublishedOfferDocumentWorkflow` | Génération d'un document à partir d'une offre publiée, si Documents/profils sont configurés. |
| `projectPublishedOfferDocument`, `generatePublishedOfferDocument` | Projection immuable et génération backend ; autoriser le demandeur avant appel. |
| `assertRevision`, `assertTransition` | Contrôles de révision et transitions du modèle commercial actuel. |
| `lifecycleOf`, `lifecycleView`, `isStoreVisible` | Dérivations/projections du cycle de vie ; pas un contrôle d'appartenance. |
| `NegotiationService` | Type du service de module ; ses opérations supposent un backend de confiance. |

Lire les champs des déclarations distribuées et la [référence de confirmation](reference.md#commercial-writes-and-confirmation-commit). Un appel de confirmation ne peut pas sérialiser rétroactivement des paiements préparés hors du lease. Le workflow brut `b2b-confirm-proposition` reste interne. Ne pas supprimer directement un draft lié, convertir une commande par une route parallèle ou modifier des gels Core par CRUD.

Les chemins `@mantajs/core/negotiation/lib/*` sont des exports techniques pour les intégrations livrées, sans garantie de stabilité générale ni sécurité pour un appel non authentifié. Les handlers HTTP qui s'y trouvent sont des adaptateurs, pas des primitives dispensant de vérifier l'acteur. Les événements commerciaux sont des lignes d'outbox durables sans dispatcher universel ; aucun subscriber ne doit supposer une livraison exactement une fois.

## Interfaces et intégrations facultatives

Core n'exporte pas de `negotiation/admin-ui`. Les composants et l'éditeur natif sont dans chaque plugin métier ; ils utilisent les peers natifs de l'application. Les templates, bibliothèques et providers Documents appartiennent à l'application : [contrat Documents](documents.md). La Notification native et ses garanties sont décrites dans [livraison](delivery.md).

Le contrat optionnel d'attribution Sales reste distinct. Sans plugin Sales, aucun callback d'attribution ni filtrage de portefeuille n'est installé. Les faits commerciaux existants et l'identité du demandeur de document conservent leurs contrôles de portée et de révocation.


## Portée des capacités personnalisées

L’enregistrement d’une capacité active ses origines pour toute l’application, y compris les API HTTP communes du Core. Son `id` identifie uniquement cet enregistrement : il ne partitionne pas les dossiers, les droits ou les workflows. Les dossiers d’une même origine utilisent les mêmes statuts et restent accessibles aux acteurs autorisés par les règles communes.

Les règles supplémentaires d’un plugin personnalisé ne sont pas automatiquement appliquées aux API Core. Une validation ajoutée uniquement dans sa propre route peut être contournée par une API commune autorisée. Un usage exigeant de telles restrictions doit les faire respecter sur toutes les entrées concernées, ou ne pas utiliser cette activation commune tant que cette intégration n’est pas assurée. Cette version ne fournit pas de workflows personnalisés isolés.
