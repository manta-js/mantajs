---
title: "Gérer les comptes entreprise et les accès"
lang: fr
status: candidate-preview
---

# Gérer les comptes entreprise et les accès

Choisissez comment vos clients professionnels rejoignent la boutique, examinez leurs demandes et maintenez les accès de chaque entreprise.

<a id="registration-policy"></a>
## Choisir l’admission des nouvelles entreprises

Dans **Settings → Company access**, sélectionnez **Company registration**. L’admission contrôle les nouvelles demandes ; elle est distincte du mode de commerce de la boutique.

| Mode d’admission | Expérience client |
| --- | --- |
| Avec revue (défaut) | Le formulaire professionnel crée une demande en attente. L’approbation marchande crée ou sélectionne la Company et active directement le rattachement Buyer du demandeur. |
| Immédiat | Une demande valide crée une nouvelle Company, son adresse de facturation et un Buyer actif dans une transaction. Aucune invitation n’est nécessaire pour ce demandeur. |
| Sur invitation | L’inscription professionnelle publique est refusée. Le marchand peut créer une Company et inviter des contacts, ou un acheteur actif inviter des collègues. |

Changer de mode affecte les nouvelles demandes. Ce changement n’approuve pas les demandes en attente et ne retire pas les Buyers existants. L’admission immédiate ne rattache jamais automatiquement à une entreprise existante par correspondance de nom, de TVA ou d’e-mail.

**Allow new invitations and link rotation** est un réglage distinct. Suspendre l’émission bloque les nouveaux liens et leurs renouvellements ; les liens émis restent valides jusqu’à expiration ou révocation explicite. Les rattachements actifs restent en place. Configurez **Storefront acceptance URL** avant l’émission d’invitation ; utilisez HTTPS en production. L’approbation d’une demande d’accès fonctionne indépendamment de ces réglages d’invitation et de l’envoi d’e-mail.

![Vue historique des choix d’inscription entreprise dans Admission and invitation settings.](../../assets/core/04-merchant-admission-options.png)

Capture historique : le choix actuel avec revue est **Review access requests, then grant access (default)**. Revue, accès immédiat et invitation seule restent distincts du mode de commerce. Interface anglaise dans un environnement de test synthétique ; valeurs privées masquées. [Voir en taille réelle](../../assets/core/04-merchant-admission-options.png).

Dans la liste actuelle de l’Admin, invitation_only porte le libellé « Merchant invitations only ». Ce choix ferme les demandes autonomes de création d’entreprise ; les Buyers actifs peuvent toujours inviter des collègues lorsque l’émission est activée.

<a id="professional-form"></a>
## Le formulaire professionnel

Manta recueille les données de connexion et de contact de la personne ainsi que les informations légales et de facturation de l’entreprise dans le même parcours. L’application fournit la devise depuis sa configuration de région. Une demande en attente ne crée aucun rattachement entreprise actif.

![Camille saisit les informations légales et de facturation d’Atelier Rivage dans le formulaire professionnel Manta.](../../assets/core/01-business-registration.png)

Le formulaire réel distingue les données personnelles et celles de l’entreprise. Le mot de passe est masqué. Interface anglaise dans un environnement de test synthétique ; valeurs privées masquées. [Voir en taille réelle](../../assets/core/01-business-registration.png).

<a id="review"></a>
## Examiner une demande professionnelle

![Admission avec revue : demande, approbation marchande, Company et Buyer actif, puis espace entreprise.](../../assets/core/admission-fr.svg)

L’approbation donne directement l’accès entreprise au demandeur connecté. [Voir en taille réelle](../../assets/core/admission-fr.svg).

1. Ouvrez **Companies → Access requests** dans l’Admin et sélectionnez la demande. Vérifiez l’identité légale, le contact et la facturation.
2. Sélectionnez **Approve and grant access** pour créer la Company ou sélectionnez explicitement une Company existante après vérification de son identité légale. L’approbation crée ou réactive le rattachement Buyer du demandeur enregistré.
3. Dans la session client du demandeur, actualisez le sélecteur d’espace puis ouvrez l’entreprise. Aucune invitation ni seconde acceptation n’est nécessaire pour ce demandeur.
4. Pour refuser, rejetez avec un motif. Le client peut lire ce motif et soumettre une demande corrigée.

L’approbation conserve le compte Customer natif et sa connexion. Une demande en attente ne donne aucun accès entreprise ; une demande rejetée reste visible avec son motif. Les invitations restent le parcours distinct pour ajouter des collègues.

<a id="existing-company"></a>
## Ajouter un accès à une entreprise existante

Le marchand peut créer directement une entreprise dans **Companies**, compléter sa fiche et inviter des contacts sans fabriquer une demande d’admission. Les acheteurs existants utilisent **Team** dans Manta pour inviter leurs collègues. [Suivre le parcours d’invitation](invitations.md).

Dans **Buyers → Team invitations**, sélectionnez une entreprise pour suivre les invitations émises par le marchand ou les membres de son équipe. Chaque ligne affiche le nom et l’e-mail natifs actuels de l’émetteur lorsqu’ils sont disponibles, l’état de l’invitation, son expiration, sa date d’acceptation et son état d’envoi. Un émetteur indisponible ou ambigu apparaît comme **Unknown issuer**. La relance renouvelle un lien en attente ou expiré ; la révocation bloque un lien en attente. Un échec d’envoi n’annule pas un rattachement déjà accordé par approbation d’une demande d’accès.

Le marchand peut aussi accorder un rattachement Buyer à un Customer existant par les contrôles Admin autorisés. **Create buyer** peut créer un contact Customer invité sans connexion ; cette action ne crée aucun mot de passe et n’envoie aucune invitation. Utilisez le parcours d’invitation pour donner à cette personne un accès Store.

<a id="revoke"></a>
## Suspendre ou révoquer un accès

Révoquez le rattachement Buyer dans l’Admin pour retirer l’accès d’une personne à cette entreprise. Suspendez la Company pour bloquer ensemble les accès Store de ses acheteurs. Ces deux contrôles conservent l’historique d’achat. Le compte Customer natif et les rattachements aux autres entreprises restent distincts.

Révoquer une invitation en attente bloque ce lien. Retirer un membre ayant accepté passe par les contrôles d’accès Buyer. Les anciennes invitations émises avant la révocation d’un Buyer ne rétablissent pas son accès : un lien renouvelé après révocation constitue une nouvelle autorisation explicite.


## Suivre les acheteurs et leurs rattachements

L’annuaire Buyers reprend le tableau Customers natif : Email, Name, Account et First seen, avec une Company compacte (la première entreprise active puis +N). Il liste les personnes ayant au moins un rattachement Buyer actif. Les rattachements inactifs restent visibles dans l’historique de leur fiche. Account indique Registered ou Guest selon Customer.has_account ; ce n’est ni un état d’invitation ni un rôle dans l’entreprise.

La fiche Buyer conserve l’éditeur de contact natif, un tableau Companies, les commandes B2B auxquelles la personne a participé, JSON et Metadata. Les adresses personnelles restent dans la vue particulière ; les adresses partagées appartiennent à la Company.

La fiche Company présente ses Company groups, son tableau Orders natif, ses membres actifs et ses invitations. Les états pending, accepted, expired et revoked sont distincts de l’inscription du compte. Une invitation seule ne crée ni Buyer actif ni compte Customer. Team invitations présente son auteur et le suivi d’envoi.

Core possède Settings → Commerce et Settings → Company access dans les deux Admins. Dashboard organise seulement la navigation et redirige son ancienne URL. Orders conserve les colonnes natives et leur ordre, avec Company juste avant Customer ; le détail place Company en premier et son contact de transaction en dessous.
