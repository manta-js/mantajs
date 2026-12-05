# Autorisation et sécurité

Les routes `/store/b2b/*` authentifient un Customer par session/bearer ; `/admin/b2b/*` un User par session/bearer/API key. Les routes Store revalident l'accès actuel à la Company ; connaître un identifiant ne suffit pas. Le transfert Store vérifie également le propriétaire du panier et ne permet pas `prepared_order` au client. Le marchand fournit une justification pour transférer un panier.

Les notes, responsable, échéances internes, journal, snapshot brut du transfert et justification ne doivent pas entrer dans les projections Store. Les messages et champs publics utilisent des projections explicites. Les réponses Admin sont `private, no-store` ; ne pas mettre les réponses authentifiées en cache partagé.

Les gardes bloquent les conversions natives et paiements avant confirmation sur une Order liée. Les mutations natives Core restent autorisées pendant preparation, sous le lease partagé d’adoption ; après engagement, elles passent par la façade vérifiant Company, draft et révision. La garde générique de workflows du Core doit rester installée ; elle ferme notamment les workflows réservés de la suite et les primitives natives non autorisées sur ce point d'entrée HTTP. Un backend de confiance peut toujours exécuter ses workflows : sa propre politique reste sa responsabilité.

Tester au minimum accès interentreprises, Buyer révoqué avec session existante, ID direct, entrée invalide, révision périmée, source déjà transférée, paiement engagé et contournement natif. Les tests de handlers n'établissent pas le comportement des middlewares HTTP réels. Aucun secret, token réel ou preuve bancaire privée ne doit être stocké dans les exemples ou logs.


## Portée des permissions Admin natives

Les API marchandes de ces modules utilisent le guard global `authorizeAdmin` du Core. Avec RBAC natif installé, un contexte `req.rbac_context.scope` non nul est refusé avant le guard natif, sans le vider ni transformer l'acteur. Un droit limité à Company A ne donne donc pas accès aux collections globales, aux paniers ni aux dossiers d'une autre Company. Les marchands de ces API nécessitent les permissions globales documentées. La délégation Admin limitée à une entreprise n'est pas une capacité fournie ; une façade dédiée devrait vérifier ses ressources et ses filtres elle-même. Ce choix ne modifie pas l'isolation Store des Buyers par Company. Sans RBAC, les Users marchands authentifiés restent les administrateurs de confiance de l'application Medusa.


## Portée des capacités personnalisées

L’enregistrement d’une capacité active ses origines pour toute l’application, y compris les API HTTP communes du Core. Son `id` identifie uniquement cet enregistrement : il ne partitionne pas les dossiers, les droits ou les workflows. Les dossiers d’une même origine utilisent les mêmes statuts et restent accessibles aux acteurs autorisés par les règles communes.

Les règles supplémentaires d’un plugin personnalisé ne sont pas automatiquement appliquées aux API Core. Une validation ajoutée uniquement dans sa propre route peut être contournée par une API commune autorisée. Un usage exigeant de telles restrictions doit les faire respecter sur toutes les entrées concernées, ou ne pas utiliser cette activation commune tant que cette intégration n’est pas assurée. Cette version ne fournit pas de workflows personnalisés isolés.
