---
title: "Gérer les comptes entreprise et les accès"
lang: fr
status: candidate-preview
---

# Gérer les comptes entreprise et les accès

Choisissez comment vos clients professionnels rejoignent la boutique, examinez leurs demandes et maintenez les accès de chaque entreprise.

<a id="registration-policy"></a>
## Choisir l’admission des nouvelles entreprises

Dans **B2B → Invitations → Admission and invitation settings**, sélectionnez **Company registration**. L’admission contrôle les nouvelles demandes ; elle est distincte du mode de commerce de la boutique.

| Mode d’admission | Expérience client |
| --- | --- |
| Avec revue (défaut) | Le formulaire professionnel crée une demande en attente. L’approbation marchande prépare une invitation ; le client l’accepte pour rejoindre l’entreprise. |
| Immédiat | Une demande valide crée une nouvelle Company, son adresse de facturation et un Buyer actif dans une transaction. Aucune invitation n’est nécessaire pour ce demandeur. |
| Sur invitation | L’inscription professionnelle publique est refusée. Le marchand peut créer une Company et inviter des contacts, ou un acheteur actif inviter des collègues. |

Changer de mode affecte les nouvelles demandes. Ce changement n’approuve pas les demandes en attente et ne retire pas les Buyers existants. L’admission immédiate ne rattache jamais automatiquement à une entreprise existante par correspondance de nom, de TVA ou d’e-mail.

**Allow new invitations and link rotation** est un réglage distinct. Suspendre l’émission bloque les nouveaux liens et leurs renouvellements ; les liens émis restent valides jusqu’à expiration ou révocation explicite. Les rattachements actifs restent en place. Configurez **Storefront acceptance URL** avant approbation ou émission d’invitation ; utilisez HTTPS en production.

![Le marchand sélectionne la politique d’admission dans Admission and invitation settings.](../../assets/core/04-merchant-admission-options.png)

Revue, accès immédiat et invitation seule sont des choix d’admission, distincts du mode de commerce. Interface anglaise dans un environnement de test synthétique ; valeurs privées masquées. [Voir en taille réelle](../../assets/core/04-merchant-admission-options.png).

Dans la liste actuelle de l’Admin, invitation_only porte le libellé « Merchant invitations only ». Ce choix ferme les demandes autonomes de création d’entreprise ; les Buyers actifs peuvent toujours inviter des collègues lorsque l’émission est activée.

<a id="professional-form"></a>
## Le formulaire professionnel

Carbon recueille les données de connexion et de contact de la personne ainsi que les informations légales et de facturation de l’entreprise dans le même parcours. L’application fournit la devise depuis sa configuration de région. Une demande en attente ne crée aucun rattachement entreprise actif.

![Camille saisit les informations légales et de facturation d’Atelier Rivage dans le formulaire professionnel Carbon.](../../assets/core/01-business-registration.png)

Le formulaire réel distingue les données personnelles et celles de l’entreprise. Le mot de passe est masqué. Interface anglaise dans un environnement de test synthétique ; valeurs privées masquées. [Voir en taille réelle](../../assets/core/01-business-registration.png).

<a id="review"></a>
## Examiner une demande professionnelle

![Admission avec revue : demande en attente, approbation marchande, invitation et acceptation explicite avant le rattachement actif.](../../assets/core/admission-fr.svg)

L’approbation prépare l’entreprise et l’invitation. L’acceptation avec le compte invité active le rattachement. [Voir en taille réelle](../../assets/core/admission-fr.svg).

1. Ouvrez **Admission requests** dans l’Admin et sélectionnez la demande. Vérifiez l’identité légale, le contact et la facturation.
2. Approuvez pour créer la Company ou sélectionnez explicitement une Company existante après vérification de son identité légale. L’approbation prépare l’invitation du premier contact.
3. Partagez le lien privé par le canal prévu. Le destinataire se connecte avec l’e-mail invité et accepte.
4. Pour refuser, rejetez avec un motif. Le client peut lire ce motif et soumettre une demande corrigée.

Avant d’approuver, activez l’émission d’invitations et configurez l’URL d’acceptation de la boutique. L’envoi d’e-mail peut rester désactivé si vous copiez les liens. Un échec d’envoi n’efface ni la Company approuvée ni l’invitation ; contrôlez l’état d’envoi et renouvelez si nécessaire.

<a id="existing-company"></a>
## Ajouter un accès à une entreprise existante

Le marchand peut créer directement une entreprise dans **Companies**, compléter sa fiche et inviter des contacts sans fabriquer une demande d’admission. Les acheteurs existants utilisent **Team** dans Carbon pour inviter leurs collègues. [Suivre le parcours d’invitation](invitations.md).

Le marchand peut aussi accorder un rattachement Buyer à un Customer existant par les contrôles Admin autorisés. **Create buyer** peut créer un contact Customer invité sans connexion ; cette action ne crée aucun mot de passe et n’envoie aucune invitation. Utilisez le parcours d’invitation pour donner à cette personne un accès Store.

<a id="revoke"></a>
## Suspendre ou révoquer un accès

Révoquez le rattachement Buyer dans l’Admin pour retirer l’accès d’une personne à cette entreprise. Suspendez la Company pour bloquer ensemble les accès Store de ses acheteurs. Ces deux contrôles conservent l’historique d’achat. Le compte Customer natif et les rattachements aux autres entreprises restent distincts.

Révoquer une invitation en attente bloque ce lien. Retirer un membre ayant accepté passe par les contrôles d’accès Buyer. Les anciennes invitations émises avant la révocation d’un Buyer ne rétablissent pas son accès : un lien renouvelé après révocation constitue une nouvelle autorisation explicite.

