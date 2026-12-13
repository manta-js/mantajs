# Approbations des achats Company

Core porte les rôles des Buyers actifs. Un ancien Buyer sans rôle explicite est Admin. L’Admin Company achète sans plafond ; l’Employee dispose d’un plafond mensuel par Company, Buyer et devise. Le plafond initial zéro impose une approbation même pour un achat gratuit. Les périodes suivent les mois civils UTC. Les montants sont exprimés exactement dans l’unité majeure native de la devise, avec au plus 28 chiffres entiers et 20 décimales ; aucune conversion de devise n’est appliquée.

Le montant retenu est le total final du panier natif plus le total de ses lignes de crédit : après remises, taxes et transport, avant financement par crédit. Vérifier la livraison et les taxes avant de demander l’accord. Le serveur recharge le panier Company partagé et le Buyer courant ; les montants, rôles ou identifiants transmis par le navigateur ne donnent aucun droit.

L’Employee soumet un instantané commercial figé. Un autre Admin Company actif peut l’approuver ou le refuser. Une demande en attente ou approuvée bloque les modifications ordinaires du panier. Il faut l’invalider, modifier le panier puis soumettre une nouvelle demande. Répéter une soumission active identique retrouve la même demande. Un refus ou une invalidation permet une nouvelle demande en conservant l’ancien audit. L’accord ne vaut qu’une fois pour le candidat exact, sa politique et son mois.

Les réservations empêchent deux achats concurrents de dépasser le plafond. Une action de paiement, un délai ou un résultat inconnu conserve la réservation ; un GET ne réserve et ne libère rien. Une reprise au mois suivant garde le mois initial de la réservation. Seule une annulation ou compensation vérifiée libère sa génération. Réduire un plafond conserve les engagements et consommations antérieurs et peut bloquer une nouvelle autorisation. La consommation de la commande et sa compensation sont idempotentes.

Le panier Company est partagé ; son créateur est une information historique. Un autre Employee voit seulement la référence, l’état et le demandeur d’une demande bloquante, sans son instantané ni son quota. L’Admin Company voit la demande complète. Le marchand configure les plafonds et consulte l’audit sous droits natifs ; il ne décide pas à la place de l’Admin Company.

## Notifications et reprise

Configurer `MANTA_APPROVALS_STOREFRONT_URL=https://boutique.example/fr/business-approvals` et un fournisseur de notification email Medusa. L’URL absolue désigne la vraie page du storefront, sans paramètres, fragment ni identifiants. Le message ajoute uniquement `company_id` et `approval_id` ; la page impose encore l’authentification et l’accès à la Company. Le plugin fournit au fournisseur Core Resend un sujet, du HTML échappé et un texte déjà rendus.

Les demandes préviennent les Admins Company actifs distincts du demandeur. Les décisions et invalidations préviennent le demandeur initial. Les adresses proviennent du serveur. L’outbox validée en base survit aux erreurs : réveil après le workflow, puis tâche native chaque minute, lots de vingt, huit tentatives maximum, délai exponentiel de une minute à une heure et bail exclusif de cinq minutes. Un dernier bail expiré devient un échec. Les raisons conservées sont expurgées. Une URL absente provoque une erreur de configuration et une reprise, jamais une fausse soumission réussie.

L’état `sent` signifie soumis au fournisseur natif, sans preuve de réception en boîte mail. La reprise conserve l’identifiant d’idempotence natif/fournisseur ; le fournisseur doit respecter cette idempotence pour éviter un doublon externe après incident. Après correction, le marchand autorisé peut POST `/admin/approvals/:id/notifications/retry` : le compteur borné repart pour les états en attente ou échoués, le total reste conservé. Un bail actif ou un message soumis reste intact.

Ne jamais libérer manuellement une réservation de paiement encore finançable ou inconnue. Le placement du vrai Draft négocié utilise ses callbacks dédiés après acceptation commerciale ; les autres créations directes de commande Employee exigent leur propre adaptateur qualifié. Un contrôle à la seule finalisation ne couvre pas tous les financements PSP côté client : qualifier aussi les gardes Core avant paiement et le fournisseur réellement installé.

## Installation et adaptations

Medusa 2.23.1 et Core compatible ^1.2.0 sont requis. Déclarer le plugin natif `@mantajs/approvals` ; sa découverte charge le module `approval` et l’enregistrement du workflow installe automatiquement l’extension Core. Aucun calcul de montant ni resolver côté client n’est requis. Les applications peuvent fournir explicitement `createApprovalsExtension({resolvePlacement,resolveDraftPlacement})` ou `approvalPlacementResolver`, en conservant le périmètre Company authentifié et les montants exacts serveur. Exécuter migrations et tâche planifiée natives. L’adaptateur par défaut suit la finalisation native du paiement avec la session initiale vérifiée et son reçu réservé ; une nouvelle préparation ou demande d’approbation exige toujours un panier actif. Les resolvers serveur personnalisés doivent conserver cette distinction de cycle.

La migration monétaire défensive restaure le raw uniquement s’il correspond au nombre canonique ou à son ancien arrondi à douze décimales. Un historique contradictoire, malformé ou hors bornes arrête la migration pour rapprochement explicite. Sauvegarder la base ; ne jamais remplacer silencieusement le registre canonique. Le retour arrière des notifications exige l’archivage explicite de leur historique.

[Contrat HTTP](api.md) · [English guide](guide.en.md)

## Accepter l’offre puis placer le vrai Draft

L’Employee peut accepter une offre publiée comme fait commercial de la Company, sans démarrer de paiement, réserver de quota ni créer de commande. Le premier signataire reste historique. Le Buyer authentifié qui place ensuite le véritable Draft est contrôlé séparément ; il utilise son propre budget mensuel Company/devise, commun avec ses achats Cart.

La demande lie l’ID réel du Draft, sa proposition, la révision acceptée courante et l’identifiant immuable d’acceptation. Aucun panier fictif n’est créé. Toute dérive exige une nouvelle revue ; les modifications commerciales ordinaires sont bloquées pendant une demande en attente ou approuvée. Un Admin Company distinct décide si le plafond est dépassé. Une seule réservation porte sur le montant final complet avant financement et avant la première session de paiement, pour toutes les échéances.

Une tentative de paiement conservée ne reprend qu’avec le même acteur courant, le même candidat accepté, les mêmes droits et les fournisseurs de reçus toujours installés. Une session encore finançable ou inconnue ne libère jamais automatiquement le quota. La migration additive conserve les instantanés, empreintes et générations de reçus des anciens Carts. [API et DTO de ressource](api.md).

Si un incident survient après la conversion effective du Draft, utiliser l’action de finalisation proposée par la proposition. Core reprend la tentative et les reçus initiaux de cette vraie commande, sans nouvel accord ni nouvelle réservation de quota. L’endpoint consultatif du Draft neuf ne transforme pas une commande déjà convertie en nouveau Draft.
