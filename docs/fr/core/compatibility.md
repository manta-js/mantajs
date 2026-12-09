---
title: "Compatibilité de Core"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/core/compatibility/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/core/compatibility.md"
---

# Compatibilité de Core

Source: https://mantajs.com/fr/docs/core/compatibility/

Avant d’installer ou de mettre à jour Core, vérifiez les versions Medusa et Dashboard compatibles. Consultez la matrice ci-dessous et la limite d’accessibilité de l’Admin natif, puis revenez au guide d’installation avec les versions retenues.

<a id="versions"></a>
## Versions

| Composant | Version |
| --- | --- |
| @mantajs/core | 1.0.5 |
| Medusa | 2.23.1 |

Consultez la [compatibilité des versions](../compatibility.md) pour les versions de Core, Dashboard et Medusa à utiliser ensemble.

Dans l’Admin Medusa 2.23.1 natif par défaut, Create Product peut monter des dialogues en double marqués `aria-hidden`, ce qui affecte l’accès via les technologies d’assistance. La création et la modification au pointeur restent possibles. Manta Dashboard corrige ce double montage.

<a id="versioned-reference"></a>
## Contrat détaillé versionné

Utilisez ce guide bilingue pour choisir un parcours d’intégration et suivre les exemples. Pour chaque champ, export public et limite, ouvrez la référence anglaise correspondant à votre version installée : [Identité publiée Core 1.0.5](https://mantajs.com/releases/core/1.0.5/r2/distribution.json) · [Référence versionnée complète](https://mantajs.com/releases/core/1.0.5/r2/docs/index.md). Conservez les contrôles d’accès lorsque vous appelez les workflows Medusa.
