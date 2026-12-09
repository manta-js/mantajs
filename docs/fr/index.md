---
title: "Documentation Manta"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs.md"
---

# Documentation Manta

Source: https://mantajs.com/fr/docs/

Ajoutez les achats entreprise à une boutique Medusa existante. Commencez par Core pour les comptes entreprise et leurs acheteurs, puis choisissez les plugins utiles à votre équipe marchande et à la boutique côté client. Le démarrage rapide vous accompagne jusqu’à une première commande entreprise.

<a id="fits"></a>
## Comment fonctionne Manta

Medusa gère le catalogue, les prix, les paiements, le stock et les commandes. Manta Core ajoute la Company (le compte d’achat d’une organisation) et les Buyers (les clients Medusa autorisés à acheter pour cette entreprise). L’Admin est l’interface de gestion de votre équipe marchande ; la boutique est le site utilisé par vos clients. Quotation ajoute les demandes de devis client et Sales Proposals les offres marchandes, avec le même moteur de négociation dans Core.

| Couche | Usage |
| --- | --- |
| Medusa | Catalogue, prix, paiements, stock et commandes |
| Manta Core | Entreprises, acheteurs et achats partagés |
| Plugins métier | Demandes de devis et propositions commerciales |
| Manta Dashboard | Admin B2B ou mixte, facultatif |

<a id="modules"></a>
## Plugins et feuille de route

Core, Dashboard, Quotation et Sales Proposals sont publiés sur npm. Core fonctionne dans l’Admin Medusa natif. Ajoutez Dashboard pour une navigation B2B (achats entreprise) ou mixte B2B/B2C (achats entreprise et personnels). Quotation et Sales Proposals sont des plugins facultatifs qui activent deux usages du moteur de négociation commun de Core : les demandes de devis acheteur et les offres marchandes. Chacun peut être installé séparément avec Core. Les autres plugins ci-dessous sont prévus ; aucune date de sortie ni disponibilité n’est annoncée.

| Plugin | Statut | Usage |
| --- | --- | --- |
| [Manta Core](core.md) | Publié | Comptes entreprise, rattachements d’acheteurs, groupes d’entreprises, adresses, paniers, brouillons de commande et commandes entreprise. |
| [Manta Dashboard](dashboard.md) | Publié | Une interface Admin facultative organisée pour le B2B ou le commerce mixte. Le catalogue est commun. |
| [Quotation](quotation.md) | Publié | Demandes de devis des acheteurs. |
| [Sales Proposals](sales-proposals.md) | Publié | Offres préparées par votre équipe commerciale. |
| Payment Terms | Prévu | Échéanciers de paiement entreprise. |
| Bank Transfer | Prévu | Paiements par virement bancaire. |
| Documents | Prévu | Génération de documents commerciaux. |
| Consignment | Prévu | Stocks et ventes en dépôt. |
| Approvals | Prévu | Circuits de validation des achats entreprise. |
| Store Credit | Prévu | Crédit disponible pour une entreprise. |
| Packaging Units | Prévu | Achats par conditionnement ou multiple. |
| CRM | Prévu | Contacts entreprise et suivi commercial. |
| Sales Teams | Prévu | Portefeuilles et activité des équipes commerciales. |

<a id="quickstart"></a>
## Démarrage rapide

Installez Core dans une application Medusa existante. Ajoutez Dashboard si vous souhaitez sa navigation B2B ou mixte. Le guide complet vous accompagne dans la configuration et la première commande entreprise. Un CLI de création de projet Manta et des starters de boutique sont prévus pour simplifier le démarrage ; pour le moment, suivez l’installation manuelle.

1. Installez Core, déclarez-le dans Medusa et exécutez les migrations.
2. Configurez éventuellement Manta Dashboard, puis démarrez Medusa.
3. Créez une entreprise, ajoutez un acheteur et préparez une commande dans l’Admin.

[Suivre le démarrage rapide complet](quickstart.md)
