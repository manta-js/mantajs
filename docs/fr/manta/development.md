---
title: "Développer une application Manta"
lang: fr
status: candidate-preview
---

# Développer une application Manta

Composez backend, Admin et boutique facultative, puis étendez la solution avec les contrats publics Medusa et Manta.

<a id="project"></a>
## Un projet client versionné

Le CLI candidat assemble un monorepo client versionné avec backend Medusa et Admin. Il propose deux modes de commerce, B2B et mixte, et une boutique facultative. Il ne propose actuellement aucun choix de starter ou de plugin. La boutique possède un dépôt canonique par starter : manta-js/starter-manta est le premier. L’accès à ses sources suit la visibilité et la licence réelles du dépôt. Le CLI candidat n’est pas encore disponible via npm.

<a id="components"></a>
## Comprendre les composants

Utilisez [Core](../core.md) pour les données entreprise, le rattachement Buyer, l’admission et le contexte d’achat. Conservez l’auth native Medusa : Customer pour les clients boutique, User pour l’équipe marchande. [Dashboard](../dashboard.md) organise la navigation de l’Admin marchand en B2B ou mixte ; ce n’est pas la boutique client et il n’accorde aucun droit d’achat. Catalogue, prix, paiements et Orders restent des primitives Medusa.

<a id="extend"></a>
## Ajouter les extensions selon le besoin

[Quotation](../quotation.md) ajoute les demandes de devis acheteur ; [Sales Proposals](../sales-proposals.md) ajoute les offres marchandes. Ils utilisent le moteur de négociation commun de Core. Leurs guides publiés 1.0.0 décrivent leurs versions qualifiées ; ce candidat applicatif ne qualifie pas toutes les combinaisons d’extensions. [Documents](https://mantajs.com/fr/docs/medusa-plugins/documents/) est un plugin Medusa générique séparé pour PDF, Excel et CSV. Installation, accès aux fichiers et exploitation conservent leurs contrats dans sa documentation ; le futur package npm @mantajs/documents n’est pas publié.

<a id="reference"></a>
## Utiliser les contrats publics

Dans une application Medusa existante, suivez [l’installation de Core publié](../core/installation.md) et [celle de Dashboard](../dashboard/installation.md). Utilisez ensuite [l’API Core](../core/api.md), [le modèle de données](../core/data-model.md) et [la référence d’extension](../core/extending.md). Vérifiez [la compatibilité des versions](../compatibility.md) avant de composer des packages. Consultez [les sources GitHub actuelles](https://github.com/manta-js/mantajs) et [les sources documentaires](https://github.com/manta-js/mantajs/tree/main/docs). Disponibilité des sources candidates, distribution npm et site déployé sont des états distincts.

