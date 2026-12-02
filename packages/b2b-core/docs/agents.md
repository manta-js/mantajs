# Point d'entrée pour un agent intégrateur

[Choisir le parcours](integration-recipes.md) · [Adoption](adoption.md) · [Référence commune](index.md)

Commencer par [la carte d'intégration](integration-recipes.md). Elle relie besoin/acteur/Company/politique commerciale aux routes, imports publics et exemples à suivre. Ce guide n'ajoute aucun contrat parallèle à [API](api.md), [extensions](extensions.md) et [sécurité](security.md).

1. Décrire le résultat demandé, l'acteur authentifié, le contexte personnel ou Company et la politique publique/privée. Classer le besoin : Core, application, add-on ou extension nécessaire. Ne pas inventer rôles, budgets ou droits hérités.
2. Vérifier l'archive reçue et son empreinte, puis suivre [installation](installation.md) : versions exactes, deux patchs natifs actifs 2.23.1, migrations, démarrage. La [baseline historique](verification.md) ne remplace pas la qualification d'une nouvelle composition.
3. Choisir une seule entrée de départ dans [la carte](integration-recipes.md) : ouverture Store, préparation Admin, achat personnel, checkout Company, création marchande ou backend privilégié. Les noms/flags de starters ne sont pas des options Core.
4. Exécuter l'exemple correspondant avec les ressources de l'application et compiler les imports publics depuis le paquet installé. Lire les schémas exacts avant d'ajouter un champ ; ne pas inférer un endpoint depuis son nom.
5. Vérifier résultat persistant et refus : tiers, autre Company, révocation avec token existant, chemins natifs concurrents. Contrôler contact explicite, attribution et acteur de placement ; limiter avant pagination/count et préserver les compensations natives.

Le contact n'est pas le Customer, CompanyGroup n'est pas une permission et sales channel n'est pas une autorisation. Les helpers privilégiés exigent un appelant déjà autorisé ; un identifiant fourni par le client ne le prouve pas. Ne pas collecter tous les IDs pour fabriquer une liste paginée. Les pièges et la séquence minimale sont détaillés dans [la carte](integration-recipes.md).

Aucun MCP B2B, checkout monorepo ou historique de conversation n'est requis. Consigner toute aide supplémentaire nécessaire comme défaut documentaire, ainsi que versions, configuration et contrôles effectivement exécutés. Un contrôle de fichiers n'est pas une preuve d'intégration ; les providers réels et profils exclus restent visibles dans [compatibilité](compatibility.md).
