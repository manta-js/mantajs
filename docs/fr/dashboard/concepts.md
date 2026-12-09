---
title: "Les concepts de Dashboard"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/dashboard/concepts/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/dashboard/concepts.md"
---

# Les concepts de Dashboard

Source: https://mantajs.com/fr/docs/dashboard/concepts/

Comprenez le rôle de Dashboard avant de configurer l’Admin marchand. Le helper withB2BDashboard est une fonction de configuration qui demande à Medusa de construire Manta Dashboard à la place de @medusajs/dashboard, tout en conservant vos options admin. Les plugins backend comme Core gardent leur propre configuration et leurs règles d’accès.

<a id="a-fork-of-the-medusa-admin"></a>
## Une version dérivée de l’Admin Medusa

Manta Dashboard reprend les sources officielles de l’Admin Medusa et ajoute la navigation B2B et mixte. Consultez la [matrice de compatibilité](../compatibility.md) pour la version Medusa prise en charge.

<a id="a-replacement-not-a-plugin"></a>
## Configuration de l’Admin

Configurez Dashboard avec `withB2BDashboard` dans la propriété `admin` de votre configuration Medusa. Ce helper sélectionne Manta Dashboard lors de la construction de l’Admin. Core et vos autres plugins backend restent dans le tableau `plugins`.

<a id="your-extensions-keep-working"></a>
## Vos extensions continuent de fonctionner

Les widgets, routes et pages de paramètres de `src/admin` fonctionnent comme dans l’Admin Medusa natif. Les écrans Admin ajoutés par les plugins installés sont également chargés.

<a id="core-and-dashboard"></a>
## Core et Dashboard

| Aspect | Core | Dashboard |
| --- | --- | --- |
| Nature | Plugin Medusa | Interface Admin |
| Données | Tables et migrations | Aucune |
| Routes API | `/store/b2b`, `/admin/b2b` | Aucune |
| Pages B2B | Les fournit | Les organise dans le menu |

<a id="navigation-is-not-permission"></a>
## La navigation n’est pas une permission

Dashboard conserve l’authentification, les contrôles de permissions et les contrôles d’activation des fonctionnalités natifs. Le backend reste chargé d’autoriser chaque requête.

Les fonctionnalités Enterprise nécessitent leurs modules backend Medusa et leurs licences. Consultez le [périmètre pris en charge](../compatibility.md#support).
