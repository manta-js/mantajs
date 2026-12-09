---
title: "Notes de version"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/changelog/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/changelog.md"
---

# Notes de version

Source: https://mantajs.com/fr/docs/changelog/

Ce qui change lorsque vous mettez à jour Core, Dashboard ou les plugins de devis. Consultez la compatibilité avant une mise à jour.

<a id="core-1-0-5"></a>
## Core 1.0.5 / Dashboard 1.0.4

Publiés sur npm le 8 décembre 2026. Core conserve la négociation des devis et ajoute les correctifs audités. Dashboard corrige ses déclarations TypeScript publiques : elles décrivent ses fonctions pour votre éditeur et le compilateur. Quotation et Sales Proposals restent en version 1.0.0 ; leur dépendance à Core accepte ^1.0.4, donc aussi 1.0.5. Avant une mise à jour, consultez le [guide de compatibilité](compatibility.md).

<a id="core-1-0-4"></a>
## Core 1.0.4 / Quotation 1.0.0 / Sales Proposals 1.0.0

Publiés sur npm le 8 décembre 2026. Core contient le moteur commun de négociation des devis. Quotation active les demandes faites par les acheteurs ; Sales Proposals active les offres préparées par les marchands. Cette version corrige aussi le contrôle d’identité des marchands, stabilise les colonnes CSV des acheteurs et conserve le propriétaire du verrou de validation de commande lors des reprises. Dashboard était encore en version 1.0.3 pour cette publication. Commencez par le [guide Quotation](quotation.md) ou [Sales Proposals](sales-proposals.md).

<a id="core-1-0-2"></a>
## Core 1.0.2

Cette version aligne les écrans de gestion des entreprises de Core sur l’Admin Medusa natif pour Medusa 2.23.1. [Installer Core](core/installation.md).

<a id="dashboard-1-0-2"></a>
## Dashboard 1.0.2

Dashboard passe de la base Admin Medusa 2.22.5 utilisée en 1.0.1 aux sources officielles de l’Admin Medusa 2.23.1. [Installer Dashboard](dashboard/installation.md).
