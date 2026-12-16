# Admin et Membre

Un Buyer rattache un client à une entreprise. La même personne peut être Admin chez Atlas et Membre chez Northstar. Les deux peuvent préparer un panier partagé et passer commande. Core seul n’impose ni plafond ni approbation. Les contrôles de prix, de stock et de paiement restent applicables.

Dans **Company details**, les deux profils consultent le nom de l’entreprise et ses coordonnées de facturation. Seul l’Admin peut les modifier. Si le nom de facturation était identique à l’ancien nom de l’entreprise, il suit le changement, sauf saisie explicite d’un autre nom. Un nom de facturation personnalisé reste intact. Les commandes passées et la demande d’inscription restent inchangées. Le Membre peut toujours gérer les adresses de livraison dans la rubrique dédiée.

L’Admin gère l’équipe. Lui seul peut consulter les invitations de l’entreprise, inviter, renouveler un lien ou le révoquer. Le collègue invité rejoint l’équipe comme Membre après connexion avec son adresse et acceptation. La promotion se fait séparément. L’invitation ne donne aucun accès à l’administration du marchand.

La personne qui crée une nouvelle entreprise en devient le premier Admin. Le rattachement à une entreprise existante donne normalement le profil Membre. Le marchand peut établir le premier Admin d’une entreprise créée sans acheteur. Conservez au moins un Admin actif lors d’un retrait ou d’une rétrogradation.

## API

Les valeurs de rôle sont `admin` et `member` dans l’API et en base. Le rôle par défaut est `member`.

Dans la liste des entreprises du client connecté, lire `buyer_capabilities` pour l’entreprise sélectionnée. Afficher la modification de l’identité et de la facturation avec `company.manage`, les actions d’invitation avec `invitations.manage` et les changements de rôle avec `members.manage`. Actualiser les droits au changement d’entreprise. Masquer les actions si les droits manquent. Le serveur vérifie chaque opération. Seul le marchand peut renouveler un lien Admin.
