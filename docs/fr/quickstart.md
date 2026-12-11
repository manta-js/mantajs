---
title: "Essayer Manta"
lang: fr
status: candidate-preview
---

# Essayer Manta

Suivez un premier achat entreprise sur une installation candidate préparée. Prévoyez environ cinq minutes une fois l’application et les comptes de test prêts.

<a id="availability"></a>
## Préparer votre essai

Le créateur de projet n’est pas encore publié sur npm. Le candidat associe Core 1.1.0 et Dashboard 1.0.5 à la boutique Manta. Demandez au mainteneur une installation B2B ou mixte préparée : URL boutique, URL Admin, comptes client et marchand synthétiques, catalogue et moyen de paiement de test. Utilisez ses données de test. Ce guide n’annonce aucune démo publique ni installation de production.

Si vous disposez déjà de cette installation, ouvrez la boutique et l’Admin dans des sessions navigateur distinctes. Pour intégrer les packages publiés à un projet Medusa existant, suivez [l’installation de Core](core/installation.md) et [celle de Dashboard](dashboard/installation.md). Ces références décrivent les versions publiées, pas ce candidat applicatif.

<a id="account"></a>
## 1. Se connecter et demander une entreprise

Créez un compte client ou connectez-vous avec le compte fourni. L’authentification utilise l’identité Customer native de Medusa. Demandez une entreprise avec des données synthétiques, par exemple Atelier Rivage. Avec la politique d’admission review par défaut, la demande reste en attente jusqu’à acceptation par le marchand. Un Customer connecté ne devient pas automatiquement Buyer autorisé de l’entreprise.

![Manta confirme que la demande entreprise attend la revue du marchand.](../assets/core/02-request-awaiting-review.png)

La demande est enregistrée ; l’accès entreprise reste en attente. Interface anglaise dans un environnement de test synthétique ; valeurs privées masquées. [Voir en taille réelle](../assets/core/02-request-awaiting-review.png).

<a id="review"></a>
## 2. Admettre l’entreprise dans l’Admin

Connectez-vous à l’Admin avec le User marchand. Ouvrez **Companies → Access requests**, sélectionnez la demande en attente puis **Approve and grant access**. L’approbation crée l’entreprise et active le rattachement Buyer du demandeur enregistré. Dans sa session client existante, actualisez le sélecteur d’espace puis ouvrez l’entreprise : les achats sont accessibles directement, sans invitation ni nouvelle acceptation. Si l’installation utilise immediate, l’admission est immédiate ; invitation_only exige une invitation. Consultez [les comptes et accès](manta/accounts-access.md) pour ces politiques.

![Vue marchande historique de la demande d’admission d’Atelier Rivage dans l’Admin Medusa natif.](../assets/core/03-merchant-request-review.png)

Capture historique de l’ancien parcours d’approbation par invitation. L’action actuelle **Approve and grant access** active directement le rattachement du demandeur. Interface anglaise dans un environnement de test synthétique ; valeurs privées masquées. [Voir en taille réelle](../assets/core/03-merchant-request-review.png).

<a id="invite"></a>
## 3. Inviter un collègue

Depuis l’espace entreprise, invitez un second client synthétique avec une boîte contrôlée par l’opérateur de l’essai. Tout Buyer actif peut inviter ; cela ne dépend pas d’un rôle d’administrateur d’entreprise. Ouvrez l’invitation dans une autre session client, authentifiez-vous avec l’adresse attendue et acceptez. Le collègue rejoint la même entreprise. Si l’email de test n’est pas disponible, demandez au mainteneur l’invitation via l’environnement de test.

Dans l’Admin, ouvrez **Buyers → Team invitations** puis sélectionnez cette entreprise. Vérifiez l’émetteur membre, l’état de l’invitation et son état d’envoi. Les invitations émises par le marchand apparaissent dans la même liste.

<a id="4-first-company-order"></a>
## 4. Choisir l’entreprise et commander

Vous suivez un ancien favori pour les packages publiés ? Retrouvez [la recette conservée de première commande entreprise](quickstart/published-packages.md#4-first-company-order). Les étapes ci-dessous utilisent l’application candidate préparée.

Choisissez Atelier Rivage dans le sélecteur d’espace, ouvrez le catalogue et ajoutez un produit disponible à son panier entreprise. Vérifiez entreprise, quantité, adresse de livraison et prix avant d’utiliser le paiement de test fourni. La commande résultante est un Order Medusa natif lié à l’entreprise ; retrouvez-le dans la boutique et l’Admin. Paniers et commandes entreprise sont partagés avec les collègues autorisés.

En mode mixte, revenez aux achats personnels et vérifiez leur panier distinct. En mode B2B, l’espace personnel donne accès au profil et aux entreprises, sans parcours d’achat personnel. Un Buyer non admis ou révoqué ne doit pas retrouver les achats entreprise par un lien enregistré. Si le checkout échoue, vérifiez admission, entreprise sélectionnée, stock et configuration du paiement de test avant de recommencer.

![Catalogue entreprise d’Atelier Rivage avec le sélecteur d’espace ouvert.](../assets/core/05-company-catalog.png)

Camille peut ouvrir deux espaces entreprise autorisés ou revenir au compte personnel. Interface anglaise dans un environnement de test synthétique ; valeurs privées masquées. [Voir en taille réelle](../assets/core/05-company-catalog.png).

<a id="next"></a>
## Comprendre et développer

Poursuivez avec [les concepts Manta](manta/concepts.md), [les invitations](manta/invitations.md), [les achats](manta/purchasing.md) et [le développement applicatif](manta/development.md). Conservez l’identifiant de commande de test pour demander de l’aide au mainteneur ; nettoyez comptes et commandes synthétiques selon la procédure de l’environnement d’essai.

[Le démarrage des packages publiés](quickstart/published-packages.md) conserve la configuration manuelle complète et la recette de première commande entreprise.
