# Invitations

[Guide français](index.md) · [English](../en/invitations.md)

Invitez un collègue dans une entreprise existante et suivez son invitation jusqu’à son arrivée.

## Vérifier la destination

Dans les paramètres d’accès des entreprises, vérifiez que les invitations sont autorisées et contrôlez l’URL d’acceptation. L’assistant utilise `http://localhost:8000/business-invitation` en local. Pour une boutique déployée, définissez `MANTA_INVITATION_ACCEPT_URL` sur le backend avec l’adresse HTTPS de la page d’acceptation, puis redémarrez le backend.

## Transmettre le lien

1. Côté marchand, ouvrez l’entreprise dans le Dashboard. Côté boutique, sélectionnez l’entreprise et ouvrez **Équipe**. Seuls les Admins de cette entreprise peuvent y consulter et gérer les invitations.
2. Saisissez l’adresse de connexion du destinataire et envoyez l’invitation. Vérifiez qu’elle est en attente. Un collègue invité depuis **Équipe** devient Membre après acceptation.
3. Transmettez le lien privé directement au destinataire. L’envoi automatique par e-mail nécessite une configuration distincte. Vérifiez l’état de l’envoi avant de renvoyer un message.

## Rejoindre l’entreprise

Ouvrez le lien, puis connectez-vous ou inscrivez-vous avec l’adresse invitée. Vérifiez l’entreprise et acceptez. Sélectionnez son espace et demandez à l’expéditeur de vérifier votre présence dans l’équipe. Si un autre compte est connecté, changez de compte avant d’accepter.

## Remplacer ou annuler un lien

Un Admin de l’entreprise peut renouveler une invitation Membre ou révoquer un lien en attente. Pour renouveler une invitation Admin, contactez le marchand. Chaque renouvellement remplace le lien précédent. La suspension des invitations bloque les créations et les renouvellements. Les liens existants restent valides jusqu’à expiration ou révocation.

[Vérifier le rattachement](buyers.md)
