# Rôles dans une entreprise

Core 1.1.0-beta.1 introduit deux rôles sur chaque rattachement Buyer–Company. Ils ne modifient ni le compte Customer natif de la personne ni les permissions Admin du marchand. Une personne peut être Admin dans une entreprise et Employee dans une autre.

| Rôle | Accès à l’entreprise |
| --- | --- |
| Admin | Préparer les achats, gérer l’équipe et ses rôles, passer commande avec les contrôles habituels du checkout. |
| Employee | Préparer les paniers partagés, consulter les ressources de l’entreprise et inviter un autre Employee si les invitations sont actives. Passer commande nécessite une autorisation explicite apportée par une extension installée. |

Les rattachements existants migrent vers Admin. Le demandeur d’une inscription d’entreprise devient Admin quand sa demande est approuvée. Une nouvelle invitation propose Admin par défaut ; son émetteur peut choisir Employee. Un Employee ne peut ni inviter un Admin ni se promouvoir. Le destinataire doit toujours se connecter et accepter l’invitation avant de devenir membre. Une adresse email identique ne suffit jamais à accorder l’accès.

Dans l’Admin, choisissez le rôle dans le formulaire d’invitation ou dans le tableau Buyers de l’entreprise. Dans un storefront connecté, l’Admin de l’entreprise modifie le rôle depuis Team. Le serveur vérifie le rattachement courant à chaque opération et conserve au moins un Admin actif lors d’un changement de rôle. Cette version ne propose ni éditeur de rôles personnalisés ni visibilité par département.

Pour les intégrations, `GET /store/b2b/me/companies` expose `buyer_id` et `buyer_role`. Les membres et invitations exposent `role`. Utilisez `POST /store/b2b/companies/:company_id/buyers/:customer_id/role` avec `{ "role": "admin" }` ou `{ "role": "employee" }`. L’identifiant cible est celui du Customer natif. L’équivalent marchand est `POST /admin/b2b/companies/:company_id/buyers/:customer_id/role`, soumis aux permissions natives de modification d’entreprise.

Sans extension accordant explicitement le droit de commander, le checkout Employee est refusé. Le plugin optionnel Approvals porte les seuils de dépenses, demandes, décisions et notifications ; ces données ne sont pas des champs du rôle Core. La revue d’une inscription d’entreprise par le marchand reste distincte de l’approbation d’un achat.

Ce guide décrit le candidat 1.2 non publié. Les reçus des anciennes distributions npm ne qualifient pas ces changements. L’acceptation d’une offre négociée et les callbacks de paiement natifs nécessitent leur propre qualification connectée avant livraison ; bloquer une conversion Employee ne prouve pas le fonctionnement complet du parcours d’approbation.
