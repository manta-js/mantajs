# Acheteurs

[Guide français](index.md) · [English](../en/buyers.md)

Rattachez un client à la bonne entreprise et vérifiez ce qui change lorsqu’il passe d’un espace à l’autre.

## Une entreprise et ses membres

Une Company est un compte entreprise avec sa devise, ses adresses, ses groupes commerciaux et son historique d’achat. Un Customer est une identité de connexion. Un Buyer est le rattachement de ce Customer à une Company. Sélectionner une entreprise change le contexte d’achat ; les commandes personnelles et professionnelles restent distinctes.

Les profils **Admin** et **Membre** peuvent consulter l’équipe, partager un panier, commander au tarif de l’entreprise et consulter ses commandes. Chaque rattachement a son propre rôle. L’API utilise `admin` pour Admin et `member` pour Membre. Aucun de ces rôles ne donne accès au Dashboard du marchand.

En tant qu’Admin de l’entreprise, ouvrez **Équipe** et invitez un collègue par e-mail. Après son acceptation, utilisez le bouton à côté de son nom pour lui attribuer le rôle Admin et lui confier la gestion de l’équipe. Pour lui retirer ces droits, rendez-lui le rôle Membre. Avant de retirer ou de rétrograder le dernier Admin actif, promouvez un autre membre.

## Ajouter un accès à une entreprise existante

Dans **Entreprises**, ouvrez la fiche de l’entreprise existante. Vérifiez sa raison sociale et son adresse de facturation, puis invitez l’acheteur avec son adresse de connexion.

La sélection d’un client existant ou la saisie d’une adresse e-mail lance une invitation. Son destinataire doit l’accepter. Pour une entreprise créée sans acheteur, la première invitation du marchand réserve par défaut l’accès Admin. Tant que ce lien est valide, les invitations suivantes proposent le rôle Membre par défaut.

## Acheter pour deux entreprises

1. Connectez-vous avec un compte rattaché aux deux entreprises. Sélectionnez la première et ajoutez une variante à son panier.
2. Passez à la seconde entreprise. Si vous êtes Admin dans la première et Membre dans la seconde, ouvrez **Équipe**. Vous voyez les membres sans pouvoir inviter de collègue. Vérifiez les prix, les adresses et les commandes. Chaque entreprise conserve son panier.
3. En mode mixte, revenez à votre espace personnel pour consulter vos achats. Si une entreprise manque, demandez au marchand de vérifier son état et votre rattachement.

## Suspendre ou révoquer un accès

Révoquez le rattachement dans l’Admin pour retirer l’accès d’une personne à cette entreprise. Suspendez l’entreprise pour bloquer ensemble les accès Store de ses acheteurs. Ces deux contrôles conservent l’historique d’achat. Le compte client natif et les rattachements aux autres entreprises restent distincts.

La révocation invalide définitivement le lien. Retirer un acheteur annule aussi les invitations en attente qui lui sont destinées dans cette entreprise. Pour rétablir son accès, créez une nouvelle invitation. Un Membre réactivé conserve ce rôle jusqu’à sa promotion explicite.

## Ajouter un collègue

[Envoyer une invitation](invitations.md)
