# Manta Core 1.0.0 — référence

Candidat de diffusion pour Medusa **2.23.1**, UI **4.3.1** et React **19.3.1**. Le Core attribue les ressources d’achat à une Company tout en conservant les comptes personnels Customer. Cette documentation décrit le contrat ; la qualification de l’archive finale reste soumise au verdict de livraison.

## Intégrer

1. Décider du périmètre avec [adoption](adoption.md) et [compatibilité](compatibility.md).
2. Installer l’archive et les deux patchs via [installation](installation.md).
3. Choisir [le parcours](integration-recipes.md), puis les [API](api.md) et [recettes](use-cases.md).

## Étendre et exploiter

- [Domaine](overview.md), [données et invariants](data.md).
- [Services, workflows et événements](extensions.md), [frontières de sécurité](security.md).
- [Contrats natifs délégués](native-api.md), [routes](routes.md) et [inventaire](api-route-inventory.md).
- [Segmentation Admin B2C/B2B](segmentation.md).
- [Migrations, reprise et diagnostic](operations.md).
- [Version 1.0.0 et upgrade](release.md), [état de vérification](verification.md).
- [Entrée agent](agents.md), [manifeste documentaire](release-manifest.json).

L’Admin Medusa natif utilise les pages du Core. Le Dashboard Manta est une option de navigation ; il n’accorde aucun droit et ne remplace aucune règle backend. Le storefront, ses parcours et les providers appartiennent à l’application.

Les [anciennes compatibilités](compatibility-history.md), [notes de version](release-history.md) et [preuves de baseline](verification-history.md) restent disponibles pour leur édition d’origine. Elles ne qualifient pas ce candidat. Les captures historiques sont identifiées comme telles.
