# Adopter ou écarter Manta Core

[Référence](index.md) · [Domaine](overview.md) · [Choisir une intégration](integration-recipes.md) · [Vérification](verification.md)

## Le problème traité

Une personne peut commander pour elle-même, pour son employeur et pour une autre entreprise. Lier tout l'historique au seul Customer rend le départ d'un acheteur ou le travail entre collègues difficile. Core attribue les ressources d'achat à une Company, tout en conservant l'identité et la provenance de chaque action.

Alice est un **Customer** natif. Elle est **Buyer actif** de A et B. Dans un onglet A, elle crée un **Cart natif attribué à A** ; Karim, membre de A, peut le reprendre et le finaliser. L'**Order native attribuée à A** conserve Alice comme initiatrice et Karim comme acteur de placement. Après révocation d'Alice, ses prochains accès A sont refusés avec son token existant ; ses achats personnels et B restent séparés. Le contact de réception peut être une adresse d'équipe : il ne remplace ni Alice ni Karim et ne crée pas un Customer factice.

Cette baseline partage paniers, carnet et historique entre tous les membres actifs de la même Company. Si chaque acheteur doit voir uniquement ses propres commandes, une politique supplémentaire est nécessaire sur l'ensemble des accès.

## Cinq usages, des responsabilités différentes

Les noms ci-dessous désignent des compositions de recette, pas des options du plugin. Le [bilan](verification.md) précise ce qui a été joué et les limites des providers.

| Usage | Apport de Core | À porter par l'application ou un add-on |
| --- | --- | --- |
| Public + Company (`company-shop`) | Achat personnel natif, ouverture Company par Customer authentifié, collègues et ressources partagées. | Le même tarif public peut rester applicable. Appartenance ne vaut ni agrément professionnel ni remise ; l'application choisit son interface. |
| Portail revendeur privé (`reseller-portal`) | Company, membres, groupes commerciaux et contexte de prix/promotions. | Admission, validation revendeur, accès au catalogue et fermeture des voies publiques/natives. Protéger aussi l'ouverture Store de Company ; un canal seul ne rend pas le portail privé. |
| Retail et professionnel (`retail-reseller`) | Une personne achète dans les deux contextes sans transformer son groupe personnel en tarif Company. | Choix du contexte, canaux/catalogues et audiences commerciales, caches distincts ; vérifier les chemins natifs concurrents. |
| Fournisseur avec devis (`professional-supplier`) | Comptes professionnels, conditions natives et Draft Orders attribués. | La négociation bilatérale avec publication, révision et expiration utilise Proposition Management. Company Payment Options et Bank Transfer complètent les conditions/paiements selon le besoin ; Core seul ne fournit pas ces fonctions. |
| Commerce mixte (`complete-commerce`) | Même attribution Company et mêmes frontières B2C/B2B au sein de la composition. | Assembler les add-ons nécessaires et qualifier leurs parcours ensemble. Ce nom ne promet pas tous les métiers B2B, ni les interfaces Weight Shipping/Consignment. |

Les recettes concrètes et leurs refus sont dans [use cases](use-cases.md). La [carte d'intégration](integration-recipes.md) indique les entrées publiques à utiliser.

## Qui fait quoi ?

| Couche | Responsabilité |
| --- | --- |
| Medusa natif | Customer/User, catalogue, Pricing, Promotion, taxes, stock, paiements, fulfillment, Order et moteur Draft. Core transmet le contexte commercial et conserve leurs calculs/workflows. |
| Core | Company/adresses, Buyer, CompanyGroups commerciaux, attribution durable Cart/Order, créateur/acteur, partage, protections Company et segmentation des listes/export. Admin fournit les espaces B2B et réutilise les détails/actions natifs. |
| Politique applicative | Admission privée, validation professionnelle, interface de choix du compte, visibilité du catalogue, conditions commerciales décidées, providers et autorisation des intégrations backend. Core ne décide pas qui mérite une remise. |
| Add-ons | Devis bilatéraux, conditions de paiement Company, virement bancaire, livraison au poids ou consignation selon leurs contrats et compositions qualifiées. Installer un add-on ne qualifie pas automatiquement tous ses parcours. |
| Extension nécessaire | Invitations, acheteurs à rôles distincts, restrictions par auteur/département, budgets, approbations, holding/filiales ou héritage. Définir droits, données, voies de contournement et reprise avant de les annoncer. |

## Raisons d'adopter et raisons d'écarter

Adopter Core si les Companies sont de vrais comptes acheteurs, si plusieurs personnes doivent partager leurs ressources et si vous voulez conserver les moteurs commerce natifs. Le contrat explicite facilite l'intégration d'un storefront existant ou d'un traitement marchand autorisé.

Écarter Core si le besoin se limite à une remise personnelle CustomerGroup sans compte entreprise partagé. Reporter l'adoption si votre application exige dès maintenant une hiérarchie mère-fille, des budgets ou des permissions acheteurs que vous ne souhaitez pas développer, ou si elle ne peut accepter les contraintes suivantes.

## Contraintes à accepter avant intégration

- **Versions et patchs** : Medusa 2.23.0/UI 4.3.0, deux patchs natifs requis, installation explicite et requalification lors d'un changement de version. Voir [installation](installation.md).
- **Effet sur les consommateurs natifs** : `GET /admin/orders` et `POST /admin/orders/export` deviennent B2C ; utiliser `/admin/b2b/orders` pour le B2B. Détails et actions Company passent par `/admin/b2b/orders/:id` et `/admin/b2b/draft-orders/:id` ; les routes natives de détail et d’action répondent 404 pour une commande Company. Les listes personnelles Store excluent le B2B.
- **Partage** : les membres actifs accèdent aux ressources Company partagées ; le créateur historique n'est pas un propriétaire exclusif. CompanyGroup est une audience, sans hiérarchie ni héritage de droits.
- **Raccordement** : le plugin ne remplace pas le storefront. Les routes Company sont explicites, les helpers backend sont privilégiés et les hooks possédés par Core doivent être composés sans double enregistrement.
- **Exploitation** : tables Core/natives colocalisées dans PostgreSQL pour le profil qualifié ; migrations à sauvegarder et répéter, providers à choisir, reprise à vérifier selon leur configuration. Le rollback des colonnes de contact supprimées ne restitue pas leurs valeurs.
- **Diffusion** : la qualification technique locale ne définit pas licence, registre ou support public. Consulter les [conditions de distribution](release.md) et les limites [qualifiées](compatibility.md).
