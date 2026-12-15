# Suivre ses entreprises et commandes

Display label: **Account Manager**. Technical package, capability and API identifiers remain `sales-representative` / `sales_representative`.

Sales Representative rattache un utilisateur Admin marchand existant à une entreprise pour suivre la responsabilité des comptes et des commandes. Il ne crée ni connexion commerciale distincte ni vue restreinte de l’Admin.

Ouvrez la fiche d’une entreprise dans l’Admin. Dans **Sales representative**, choisissez un utilisateur marchand existant et enregistrez. La permission de modification de l’entreprise est requise. Une entreprise possède au plus un référent courant ; effacez la sélection pour la laisser sans référent.

Utilisez **My companies** dans la liste des entreprises pour retrouver vos affectations actuelles. Utilisez **My orders** dans les commandes pour retrouver celles dont la responsabilité a été enregistrée à votre nom. Recherche, filtres habituels et pagination restent disponibles. Retirer ce filtre de suivi rétablit la liste normale selon vos permissions natives.

Si Alice est responsable d’une entreprise et Bob passe sa commande, Alice reste la référente commerciale et Bob reste la personne ayant effectué l’action. Réaffecter ensuite l’entreprise à Camille ne réécrit pas cette commande. Une commande sans responsabilité enregistrée reste sans affectation ; le référent actuel ne sert pas à inventer son historique.

L’acceptation commerciale seule ne crée pas une commande dans My orders. La responsabilité y apparaît après le passage effectif de la commande. Reprendre le même placement conservé garde son référent sans dupliquer le fait. Une nouvelle validation peut remplacer une préparation non committée ; une responsabilité committée reste immuable.

Cette première version apporte du suivi, sans restriction d’accès commercial, commissions, quotas ou CRM. Les permissions natives du marchand restent applicables. Les starters ne proposent pas de portail de représentant côté client.

Installez le candidat et ses migrations selon le [guide d’installation](../../README.md), puis consultez le [contrat d’API et d’attribution](../index.md). La préparation des sources et une recette native ciblée ne remplacent pas la qualification finale de la suite assemblée et de son Admin.
