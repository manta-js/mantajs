---
title: "Compatibilité de Dashboard"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/dashboard/compatibility/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/dashboard/compatibility.md"
---

# Compatibilité de Dashboard

Source: https://mantajs.com/fr/docs/dashboard/compatibility/

Avant d’installer ou de mettre à jour Dashboard, choisissez la version adaptée à votre application Medusa et à votre éventuelle installation Core. Consultez la matrice des versions et la note d’accessibilité ci-dessous. Si vous avez copié les sources avec eject, vérifiez et mettez à jour cette copie vous-même.

<a id="versions"></a>
## Versions

| Composant | Version |
| --- | --- |
| @mantajs/dashboard | 1.0.4 |
| Medusa | 2.23.1 |

Consultez la [compatibilité des versions](../compatibility.md) pour les versions de Core, Dashboard et Medusa à utiliser ensemble.

Dans l’Admin Medusa 2.23.1 natif par défaut, Create Product peut monter des dialogues en double marqués `aria-hidden`, ce qui affecte l’accès via les technologies d’assistance. La création et la modification au pointeur restent possibles. Manta Dashboard corrige ce double montage.

<a id="admin-source"></a>
## Copies éjectées

Une copie éjectée appartient à votre application et ne reçoit plus les mises à jour du package.
