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

## Créer et personnaliser un projet candidat

Obtenez auprès du mainteneur l’archive préparée create-manta-app-0.3.0-fork.0.tgz et placez-la dans votre dossier de travail. Elle contient le snapshot applicatif épinglé et les packages candidats ; cet essai utilise une archive locale, pas une publication npm. Préparez Node 24.x, npm, Git 2.28 ou supérieur et une instance PostgreSQL locale démarrée. Le créateur interactif demande le nom du projet, le mode B2B ou mixte, la boutique facultative, l’email marchand et la configuration de la base. Choisissez une base de test isolée.

```bash
npx --package ./create-manta-app-0.3.0-fork.0.tgz create-manta-app my-shop
# After stopping the initial development servers, restart them with:
cd my-shop
npm run dev
```

Le créateur installe et initialise le projet, puis démarre les serveurs de développement sélectionnés. Avec la boutique choisie, ouvrez http://localhost:8000 et l’Admin marchand sur http://localhost:9000/app. L’invitation marchande privée se trouve dans apps/backend/.starter/admin-invitation.txt. Utilisez-la pour définir le mot de passe marchand, puis suivez [le parcours d’essai](../quickstart.md). Après arrêt des serveurs initiaux, lancez npm run dev depuis le projet généré pour les redémarrer. Le téléchargement des dépendances et la disponibilité de la base influent sur la durée initiale.

Pour une première personnalisation de la boutique, modifiez le titre et la description metadata dans apps/storefront/src/app/layout.tsx, puis rechargez le navigateur et vérifiez le titre de la page. La composition de la boutique se trouve dans apps/storefront/src/components/storefront.tsx ; l’entrée de route est apps/storefront/src/app/[[...slug]]/page.tsx. Ces chemins existent lorsque la boutique facultative est incluse. Conservez les contrôles d’autorisation et de contexte entreprise en personnalisant l’interface.

Si l’installation échoue, conservez le projet généré, vérifiez apps/backend/.env et suivez le README généré pour rejouer l’étape concernée : npm ci avec un lock, npm run setup, puis npm run dev. Les mainteneurs construisent l’archive depuis les sources backend de mantajs et le dépôt starter-manta épinglé séparément ; le [README du créateur](https://github.com/manta-js/mantajs/tree/main/packages/create-manta-app#maintainer-packaging) décrit la procédure réelle d’assemblage des deux dépôts.

<a id="components"></a>
## Comprendre les composants

Utilisez [Core](../core.md) pour les données entreprise, le rattachement Buyer, l’admission et le contexte d’achat. Conservez l’auth native Medusa : Customer pour les clients boutique, User pour l’équipe marchande. [Dashboard](../dashboard.md) organise la navigation de l’Admin marchand en B2B ou mixte ; ce n’est pas la boutique client et il n’accorde aucun droit d’achat. Catalogue, prix, paiements et Orders restent des primitives Medusa.

<a id="extend"></a>
## Ajouter les extensions selon le besoin

[Quotation](../quotation.md) ajoute les demandes de devis acheteur ; [Sales Proposals](../sales-proposals.md) ajoute les offres marchandes. Ils utilisent le moteur de négociation commun de Core. Leurs guides publiés 1.0.0 décrivent leurs versions qualifiées ; ce candidat applicatif ne qualifie pas toutes les combinaisons d’extensions. [Documents](https://mantajs.com/fr/docs/medusa-plugins/documents/) est un plugin Medusa générique séparé pour PDF, Excel et CSV. Installation, accès aux fichiers et exploitation conservent leurs contrats dans sa documentation ; le futur package npm @mantajs/documents n’est pas publié.

<a id="reference"></a>
## Utiliser les contrats publics

Dans une application Medusa existante, suivez [l’installation de Core publié](../core/installation.md) et [celle de Dashboard](../dashboard/installation.md). Utilisez ensuite [l’API Core](../core/api.md), [le modèle de données](../core/data-model.md) et [la référence d’extension](../core/extending.md). Vérifiez [la compatibilité des versions](../compatibility.md) avant de composer des packages. Consultez [les sources GitHub actuelles](https://github.com/manta-js/mantajs) et [les sources documentaires](https://github.com/manta-js/mantajs/tree/main/docs). Disponibilité des sources candidates, distribution npm et site déployé sont des états distincts.

