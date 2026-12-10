---
title: "Comprendre Manta"
lang: fr
status: candidate-preview
---

# Comprendre Manta

Suivez Camille et Noa pendant un achat entreprise pour comprendre la différence entre un compte client, une entreprise et ses acheteurs.

<a id="vocabulary"></a>
## Quatre notions aux fonctions distinctes

| Terme | Sens |
| --- | --- |
| Client (`Customer`) | Le compte natif Medusa de la personne. Medusa gère la connexion et les mots de passe. |
| Entreprise (`Company`) | Le compte d’achat de l’organisation, avec sa devise, ses adresses et ses achats partagés. |
| Acheteur (`Buyer`) | Le rattachement actif ou inactif qui relie un Customer à une Company. Un Customer peut appartenir à plusieurs entreprises. |
| Utilisateur marchand (`User`) | Une identité marchande Medusa native utilisée dans l’Admin. Le rattachement à une entreprise ne crée pas de compte Admin. |

![Un Customer peut avoir des rattachements Buyer dans plusieurs Companies ; les collègues partagent les ressources d’une même Company.](../../assets/core/identity-fr.svg)

La personne se connecte ; chaque rattachement Buyer autorise un contexte entreprise. L’entreprise détient les paniers, adresses et commandes partagés. [Voir en taille réelle](../../assets/core/identity-fr.svg).

<a id="access"></a>
## De la demande au rattachement

Camille fait une demande pour Atelier Rivage. Avec revue, la demande d’admission en attente n’est ni une entreprise ni un rattachement. Le marchand l’approuve et prépare une invitation. Camille se connecte et accepte explicitement : l’invitation crée ou réactive alors le rattachement Buyer. Le mode immédiat suit un autre parcours, décrit dans [Comptes et accès](accounts-access.md).

<a id="equal-access"></a>
## Les mêmes accès dans l’entreprise

Tous les Buyers actifs d’une Company active accèdent à ses ressources d’achat partagées et peuvent inviter lorsque l’émission est active. Le premier membre n’a aucun rôle de fondateur ou d’administrateur. Core ne fournit ni rôles Buyer, ni visibilité par service, ni budgets d’achat, ni circuit d’approbation financière. La revue d’admission marchande est distincte de l’approbation d’un achat.

<a id="an-example-from-first-cart-to-revocation"></a>
## Un achat partagé

1. Camille sélectionne Atelier Rivage et crée un panier. Chaque panier désigne exactement une entreprise.
2. Noa est aussi un acheteur actif d’Atelier Rivage. Noa ouvre le panier partagé et passe la commande.
3. La commande appartient à Atelier Rivage. Core conserve Camille comme créateur du panier et Noa comme personne ayant passé la commande.
4. Le marchand révoque le rattachement d’Camille. Les requêtes entreprise suivantes sont refusées, y compris pour les ressources qu’Camille avait créées. L’historique des commandes est conservé.

<a id="personal-or-company-always-explicit"></a>
## Choisir le contexte d’achat

En commerce mixte, Camille peut passer des achats personnels aux entreprises où son rattachement est actif. Un panier personnel reste personnel ; un panier entreprise reste attaché à son entreprise. Le choix d’un espace ne transfère ni panier ni commande. Le serveur contrôle l’accès entreprise à chaque requête, même avec une connexion encore valide.

<a id="company-groups-an-audience-not-a-hierarchy"></a>
## Groupes d’entreprises et audiences commerciales

Un groupe d’entreprises rassemble des entreprises à cibler avec les mêmes listes de prix et promotions. Il ne crée ni hiérarchie ni accès aux achats d’une autre entreprise. Core fournit le contexte entreprise et groupes ; Medusa calcule les prix. Être Buyer donne accès à l’entreprise, sans remise automatique.

[Suivre les prix et les achats](purchasing.md) · [Choisir un mode de commerce](commerce-modes.md)

