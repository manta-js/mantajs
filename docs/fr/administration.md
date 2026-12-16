# Dashboard du marchand

[Guide français](index.md) · [English](../en/administration.md)

Suivez une entreprise de la demande d’accès à la première commande.

## Ouvrir l’administration marchande

Après création de l’application, ouvrez **http://localhost:9000/app**. Suivez l’accès marchand privé enregistré dans `apps/backend/.starter/admin-access.json` : acceptez l’invitation native pour définir le mot de passe d’un nouveau compte, ou connectez-vous normalement si ce compte existe déjà. Cette identité est distincte des comptes clients de la boutique. Pour reprendre une initialisation de démonstration interrompue, corrigez la configuration puis relancez `npm run setup` dans le même projet. Conservez la base et les fichiers `.starter` ; l’initialisation de démonstration est refusée en production.

## Contrôles quotidiens

[Examiner les demandes et vérifier les informations de facturation](companies-access.md)

[Contrôler les invitations en attente](invitations.md)

[Vérifier les tarifs de l’entreprise](catalogue-pricing.md)

[Rapprocher les commandes de leur entreprise](orders.md)

## Lorsqu’une action est indisponible

Vérifiez que vous êtes dans le Dashboard du marchand et que vous disposez des autorisations Medusa nécessaires. Contrôlez séparément l’état de l’entreprise et le rattachement de l’acheteur. Après une interruption, rechargez la fiche avant de répéter une action.
