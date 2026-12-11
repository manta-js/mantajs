---
title: "Acheter pour une entreprise"
lang: fr
status: candidate-preview
---

# Acheter pour une entreprise

Sélectionnez un espace entreprise, préparez son panier et suivez sa commande. Manta conserve le contexte entreprise tandis que Medusa réalise les opérations commerciales.

<a id="prepare"></a>
## Préparer l’achat

1. Connectez-vous et sélectionnez l’entreprise dans le sélecteur d’espace Manta. Vérifiez son nom avant d’ajouter des produits.
2. Choisissez les produits et les quantités. Les prix du catalogue entreprise suivent les règles Medusa de cette entreprise et de ses groupes.
3. Ouvrez le panier et vérifiez l’adresse de livraison, l’e-mail de contact, le téléphone et la devise. Les adresses entreprise sont partagées ; une adresse propre au panier ne réécrit pas le carnet de l’entreprise.
4. Poursuivez avec la livraison et le paiement, vérifiez les totaux et passez la commande. Le fournisseur de paiement configuré dans votre environnement détermine cette étape.

Résultat attendu : la liste de commandes de l’entreprise contient la nouvelle commande. Elle conserve l’identité de l’entreprise, les adresses et l’attribution au moment de la commande. Une modification ultérieure d’adresse ne réécrit pas cette commande.

<a id="shared"></a>
## Reprendre le panier d’un collègue

Les acheteurs actifs d’une même Company active partagent ses paniers et son historique. Camille peut préparer un panier et Noa le commander. Core conserve Camille comme créateur et enregistre Noa comme personne ayant passé la commande. La commande appartient à la Company ; elle ne devient pas une commande personnelle de Noa.

Un panier bloqué ou transféré peut rester consultable alors que ses modifications sont refusées. Actualisez-le et demandez au marchand de vérifier son état avant de le recopier pour commander.

<a id="prices-and-promotions"></a>
## Définir les prix et promotions entreprise

En tant que marchand, ouvrez **Price Lists** ou **Promotions** de Core dans l’Admin. Dans **Create**, recherchez **Companies** ou **Company groups** et sélectionnez l’audience. Terminez les étapes Medusa natives, enregistrez, puis rouvrez **Configuration** de la liste de prix ou **Conditions** de la promotion pour vérifier **Company availability**. Le rattachement Buyer n’accorde aucune remise à lui seul.

Une entreprise est éligible si elle est sélectionnée directement **ou** appartient à un des groupes sélectionnés. Les autres conditions Medusa de l’offre doivent toujours correspondre. Les Customer groups personnels restent distincts. Retirer une entreprise d’un groupe affecte les prix futurs, pas les commandes passées.

La recherche et la pagination des entreprises masquent celles déjà sélectionnées directement ou couvertes par un groupe sélectionné. Retirer un groupe rend ses entreprises de nouveau disponibles, sauf celles encore couvertes par un autre groupe sélectionné. Les entreprises déjà sélectionnées, y compris les anciens doublons avec un groupe, restent visibles sous forme de pastilles jusqu’à leur retrait explicite ; ouvrir le formulaire ne modifie pas l’audience enregistrée.

Les groupes restent sélectionnables lorsque leurs entreprises actuelles sont déjà sélectionnées directement : un groupe cible aussi ses futurs membres, tandis que les sélections individuelles ciblent uniquement ces entreprises. Le sélecteur ne masque donc pas un groupe à partir d’un instantané de ses membres. Les droits d’annuaire sont nécessaires pour modifier ces sélecteurs ; les dates et autres conditions natives restent modifiables avec les seuls droits de l’offre.

Pour les campagnes promotionnelles, utilisez **Campaigns** de Core ou **Promotions → Campaigns** B2B dans Dashboard. Définissez les dates et le budget promotionnel natifs, puis associez des promotions entreprise. Chaque promotion porte sa propre audience ; la campagne ne propage pas le ciblage. Ce budget promotionnel est distinct des limites d’achat entreprise.

<a id="merchant"></a>
## Suivre les achats dans l’Admin

Utilisez les entrées de paniers, commandes et brouillons entreprise de Core pour les achats professionnels. Les listes natives de commandes personnelles restent distinctes. Un marchand peut préparer une commande entreprise sans la rattacher à un Customer ; Core conserve l’attribution marchande.

<a id="company-operations"></a>
## Gérer l’entreprise après son admission

Dans **Companies**, créez ou modifiez l’identité et la devise de l’entreprise. Suspendez-la pour bloquer les accès Store entreprise de ses acheteurs tout en conservant son historique ; la restauration de l’entreprise et le statut actif de chaque Buyer sont des contrôles distincts.

Dans sa vue Buyers, accordez ou retirez le rattachement d’un Customer avec les actions Admin autorisées. Le retrait conserve le Customer natif, son historique personnel et ses autres rattachements entreprise. L’acceptation d’une invitation est une autre voie de rattachement, distincte de l’attribution marchande directe.

Maintenez le carnet d’adresses de l’entreprise : modifiez l’unique adresse de facturation ; ajoutez, modifiez ou supprimez logiquement des adresses de livraison et choisissez celle par défaut. L’adresse de facturation ne peut pas être supprimée par ces contrôles d’adresse. Les adresses des transactions conservent leurs valeurs historiques.

Utilisez **Company groups** pour maintenir les audiences commerciales des listes de prix et promotions. Les groupes ne partagent ni membres, ni commandes, ni permissions héritées entre les entreprises.

Les tableaux d’entreprises, Buyers, paniers et commandes sont paginés. Changez de page, de filtre ou de recherche pour trouver la fiche voulue ; une limite de taille de page n’est pas un plafond global de 100 entreprises ou membres enregistrés. La [référence API](../core/api.md#common-formats) précise les limites et valeurs par défaut de chaque route.

<a id="recover"></a>
## Si la finalisation est interrompue

Actualisez le panier et les commandes entreprise avant de passer une autre commande. Une réponse perdue ne prouve pas l’échec de la finalisation. Si l’accès est refusé, vérifiez l’entreprise sélectionnée et demandez au marchand de contrôler le statut Company et le rattachement Buyer. Pour un panier bloqué ou transféré, le marchand vérifie l’état de préparation.

[Comprendre Manta](concepts.md) · [API développeur des paniers et commandes](../core/api.md#store-routes)

