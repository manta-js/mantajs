---
title: "Manta Core"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/core/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/core.md"
---

# Manta Core

Source: https://mantajs.com/fr/docs/core/

Core permet à plusieurs clients d’acheter pour une même entreprise et de partager ses adresses, ses paniers et son historique de commandes. Cette vue d’ensemble présente ses fonctions ; poursuivez par l’installation, puis raccordez la boutique côté client avec l’API Store.

<a id="does"></a>
## Entreprises et acheteurs

- **Entreprise** (`Company`) : le compte d’achat d’une organisation cliente, avec sa devise, son adresse de facturation et ses adresses de livraison.
- **Rattachement d’acheteur** (`Buyer`) : le lien entre un client Medusa et une entreprise. Un client peut avoir des rattachements à plusieurs entreprises et effectuer aussi des achats personnels.
- **Groupe d’entreprises** (`CompanyGroup`) : des entreprises ciblées par les mêmes listes de prix et promotions Medusa.

<a id="purchases"></a>
## Achats entreprise

Les acheteurs d’une entreprise peuvent partager un panier. Par exemple, Alice crée un panier pour Acme et Karim passe la commande. La commande reste liée à Acme ; Core conserve qui a créé le panier et qui a passé la commande. Révoquer ensuite le rattachement d’Alice conserve cet historique.

Les paniers et commandes utilisent les moteurs de commerce Medusa. Core leur transmet le contexte entreprise pour les prix et les promotions ; Medusa assure les calculs, les paiements, le stock et les expéditions.

<a id="admin-and-storefront"></a>
## Admin et boutique

Votre équipe marchande gère les comptes entreprise dans les pages Core de l’Admin Medusa, avec ou sans Manta Dashboard. Les développeurs raccordent la boutique côté client à l’API Store et les opérations marchandes à l’API Admin. Ces API s’exécutent dans votre backend Medusa ; le frontend doit appeler la famille de routes correspondant à l’utilisateur authentifié.

[Installer Core](core/installation.md)

[Consulter les API Store et Admin](core/api.md)
