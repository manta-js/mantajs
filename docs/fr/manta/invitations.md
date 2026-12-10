---
title: "Inviter des collègues dans votre entreprise"
lang: fr
status: candidate-preview
---

# Inviter des collègues dans votre entreprise

Partagez un espace entreprise grâce à une invitation que chaque collègue accepte avec son propre compte client. Tout acheteur actif d’une entreprise active peut inviter.

<a id="before"></a>
## Avant d’inviter

Sélectionnez l’espace entreprise dans Carbon et ouvrez **Team**. Votre rattachement Buyer et la Company doivent être actifs. Le marchand doit activer l’émission d’invitations et configurer l’URL d’acceptation de la boutique. Aucun rôle Buyer n’est à choisir.

<a id="invite"></a>
## Créer et partager une invitation

1. Dans **Invite a colleague**, saisissez l’adresse e-mail du collègue et sélectionnez **Create invitation**.
2. Copiez le **Private invitation link** affiché après création et partagez-le avec cette personne. La liste indique le statut, l’expiration et l’état d’envoi par e-mail.
3. Le destinataire ouvre le lien, se connecte ou crée un compte avec l’adresse e-mail invitée, puis sélectionne **Accept invitation**.
4. Actualisez **Team**. Le destinataire dispose maintenant d’un rattachement Buyer actif et peut ouvrir le même espace entreprise.

Traitez le lien comme une information d’accès privée. Il s’affiche après création ou renouvellement, pas dans les listes suivantes. Une adresse e-mail seule n’accorde jamais de rattachement : le compte connecté correspondant doit aussi posséder et accepter l’invitation.

![Un Buyer actif a préparé l’invitation d’un collègue depuis la page Team de l’entreprise.](../../assets/core/06-company-team-invitation.png)

Le lien privé d’invitation est masqué en gris. Tout Buyer actif peut inviter lorsque l’émission est activée. Interface anglaise dans un environnement de test synthétique ; valeurs privées masquées. [Voir en taille réelle](../../assets/core/06-company-team-invitation.png).

<a id="native-identity"></a>
## Utiliser le compte natif du destinataire

| Situation du destinataire | Action |
| --- | --- |
| Connexion Store existante | Se connecter et accepter avec l’e-mail invité. |
| Pas encore de compte | Créer un compte natif depuis la page d’invitation, se connecter et accepter explicitement. La création du compte seule ne consomme pas l’invitation. |
| Achats précédents en invité | Le parcours de rattachement peut associer la connexion native e-mail/mot de passe à un seul Customer invité correspondant et conserver ses commandes. Se connecter ensuite et accepter. |
| Identité ambiguë ou déjà inscrite | Utiliser la connexion habituelle, la récupération du mot de passe ou le rapprochement marchand. Le rattachement automatique refuse l’ambiguïté. |

Medusa gère les mots de passe et leur récupération. Le rattachement invité prend en charge une identité native unique e-mail/mot de passe ; OAuth ou plusieurs fournisseurs nécessitent une intégration applicative. Le rattachement de la connexion seul ne crée aucun nouveau Buyer.

<a id="delivery"></a>
## Comprendre le lien et l’état d’envoi

Les invitations expirent après 72 heures par défaut. L’envoi d’e-mail automatique est facultatif et désactivé par défaut ; le marchand configure son fournisseur natif de notifications Medusa et le template d’invitation. Un lien prêt peut être copié même lorsque les e-mails sont désactivés. Un échec d’envoi signifie que l’e-mail a échoué, pas que la Company ou l’invitation a disparu.

<a id="renew"></a>
## Renouveler ou révoquer un lien

Utilisez **Renew link** pour une invitation expirée ou un lien privé perdu. Le renouvellement remplace le secret et l’expiration : partagez le lien le plus récent. Utilisez **Revoke** pour désactiver une invitation en attente. Si l’émission est suspendue, les créations et renouvellements sont refusés ; les acheteurs actifs d’une Company active peuvent encore révoquer les invitations en attente.

Après acceptation, l’invitation est consommée. Demandez au marchand de modifier le rattachement Buyer lorsqu’un collègue part. [Gérer les accès](accounts-access.md#revoke).

<a id="recover"></a>
## Résoudre un problème d’acceptation

- **Mauvais compte :** connectez-vous avec l’e-mail invité. Une autre adresse connectée est refusée.
- **Lien expiré, révoqué ou remplacé :** demandez un nouveau lien. Réutiliser une invitation acceptée ne crée pas un autre rattachement.
- **Company suspendue ou Buyer révoqué :** demandez au marchand de revoir l’accès.
- **Réponse d’acceptation perdue :** actualisez vos entreprises avant de recommencer. Évitez de créer un second compte client.

