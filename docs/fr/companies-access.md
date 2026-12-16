# Entreprises et accès

[Guide français](index.md) · [English](../en/companies-access.md)

Choisissez le mode d’inscription, examinez les demandes et tenez la fiche entreprise à jour.

## Gérer l’entreprise après son admission

Dans **Companies**, créez ou modifiez l’identité et la devise de l’entreprise. Suspendez-la pour bloquer les accès Store entreprise de ses acheteurs tout en conservant son historique ; la restauration de l’entreprise et le statut actif de chaque rattachement sont des contrôles distincts.

Dans **Acheteurs**, un marchand autorisé peut inviter un client, modifier le rôle d’un acheteur actif ou lui retirer l’accès à l’entreprise.

Maintenez le carnet d’adresses de l’entreprise : modifiez l’unique adresse de facturation ; ajoutez, modifiez ou supprimez logiquement des adresses de livraison et choisissez celle par défaut. L’adresse de facturation ne peut pas être supprimée par ces contrôles d’adresse. Les adresses des transactions conservent leurs valeurs historiques.

Utilisez **Company groups** pour maintenir les audiences commerciales des listes de prix et promotions. Les groupes ne partagent ni membres, ni commandes, ni permissions héritées entre les entreprises.

## Choisir l’admission des nouvelles entreprises

Ouvrez les réglages Company access (`/app/settings/company-access`) pour choisir l’admission et la politique d’invitation. L’admission contrôle les nouvelles demandes ; elle est distincte du mode de commerce de la boutique.

| Mode d’admission | Expérience client |
| --- | --- |
| Avec revue (défaut) | Si la validation crée une entreprise, le demandeur en devient Admin. Si le marchand le rattache à une entreprise existante, ce nouveau rattachement lui donne le rôle Membre. Dans les deux cas, aucune invitation n’est nécessaire. |
| Immédiat | Une demande valide crée une entreprise et son adresse de facturation. Le demandeur en devient immédiatement le premier Admin. |
| Sur invitation | L’inscription publique est fermée. Le marchand peut créer une entreprise et inviter des contacts. Un Admin de l’entreprise peut inviter ses collègues depuis **Équipe**. |

Changer de mode affecte les nouvelles demandes. Ce changement n’approuve pas les demandes en attente et ne retire pas les rattachements existants. L’admission immédiate ne rattache jamais automatiquement à une entreprise existante par correspondance de nom, de TVA ou d’e-mail.

[Configurer le lien d’invitation](invitations.md)

## Le formulaire professionnel

Ouvrez `/business-access` sur votre boutique. Si vous avez un compte client, connectez-vous d’abord sur `/login`. Sinon, le formulaire professionnel recueille ensemble l’identité de connexion et la demande entreprise. En mode mixte, l’inscription personnelle sur `/register` reste distincte et ne demande pas d’accès entreprise.

Manta recueille les données de connexion et de contact de la personne ainsi que les informations légales et de facturation de l’entreprise dans le même parcours. L’application fournit la devise depuis sa configuration de région. Une demande en attente ne crée aucun rattachement entreprise actif.

## Examiner une demande professionnelle

1. Ouvrez **Access requests** dans l’Admin et sélectionnez la demande. Vérifiez l’identité légale, le contact et la facturation.
2. Approuvez pour créer la Company ou sélectionnez explicitement une Company active existante après vérification de son identité légale. L’approbation active le Customer authentifié enregistré dans la demande comme Buyer actif dans la même transaction.
3. Demandez au demandeur d’actualiser son espace entreprise après approbation. Aucune invitation initiale n’est créée ni envoyée. L’émission d’invitations peut rester suspendue pendant la revue des demandes existantes.
4. Pour refuser, rejetez avec un motif. Le client peut lire ce motif et soumettre une demande corrigée.

La validation active directement l’accès du demandeur. Pour le rattacher à une entreprise existante, le marchand vérifie son identité et choisit explicitement cette entreprise. Une correspondance de nom, de TVA ou d’e-mail ne suffit pas.

## Avant de changer la devise de l’entreprise

Vérifiez les paniers ouverts avant de changer la devise de l’entreprise. Un panier existant garde sa devise ; Manta refuse les opérations entreprise si celle-ci ne correspond plus à la devise de l’entreprise. La modification ne convertit pas un panier ouvert et ne réécrit pas une commande.

Prévoyez une région et des prix compatibles avec la nouvelle devise. Finalisez ou traitez d’abord les anciens paniers, puis ouvrez un nouveau panier dans le bon contexte entreprise. Demandez à l’intégrateur de diagnostiquer un panier incompatible plutôt que de recopier ses valeurs dans une commande finalisée.

## Créer un groupe commercial

Un groupe est une sélection d’entreprises pour le ciblage commercial. Par exemple, le groupe Revendeurs peut être l’audience d’une liste de prix. Il ne fusionne pas les entreprises, ne partage pas leur historique et ne crée pas de relation mère-fille.

1. Ouvrez **Company groups** dans l’administration et créez un groupe nommé.
2. Ouvrez sa fiche, choisissez **Add companies**, recherchez les entreprises concernées et enregistrez la sélection.
3. Vérifiez les entreprises affichées dans la fiche avant de cibler ce groupe dans une liste de prix ou une promotion.
4. Retirez une entreprise du groupe lorsqu’elle ne relève plus de cette audience. Ses accès clients et ses commandes restent distincts.

[Vérifier les tarifs entreprise](catalogue-pricing.md)

## Constituer l’équipe

[Gérer les acheteurs](buyers.md)
