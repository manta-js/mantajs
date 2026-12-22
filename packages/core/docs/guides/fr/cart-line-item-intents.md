# Confirmer une seule fois un ajout au panier

Pour chaque requête liée à une entreprise, envoyez son identifiant dans l’en-tête `X-Manta-Company-Id`.

[Contrat API](../../cart-line-item-intents.md) · [Comprendre les achats (guide anglais)](../en/commerce-and-orders.md)

Après une coupure réseau, le navigateur peut répéter un POST alors que la personne n'a cliqué qu'une fois. Le storefront crée donc un UUID pour chaque geste d'ajout, avant l'appel réseau, et conserve cet identifiant lors d'un rejeu. Un nouvel ajout volontaire reçoit un nouvel identifiant. La référence signée du panier doit déjà être enregistrée avant l'écriture des lignes.

Core fournit le nouvel endpoint Company `POST /store/b2b/carts/:cart_id/line-item-intents`. Le backend d'application mis à jour fournit son équivalent personnel `POST /store/carts/:id/line-item-intents`, utilisable sans module Core activé. Un ancien backend doit refuser ce nouveau parcours ; le storefront ne doit pas revenir automatiquement à une ancienne écriture non protégée.

Le corps contient uniquement `intent_id` et `items`, dont chaque ligne porte `variant_id` et une quantité entière. Les prix, l'acteur et les droits proviennent du serveur. Un identifiant réutilisé avec un autre panier, acteur, espace ou contenu est refusé. Les droits actuels du Buyer et les gardes du panier restent contrôlés, y compris pour un résultat déjà enregistré. Le créateur historique d'un panier Company partagé n'en devient pas le propriétaire privé.

Une réponse 200 doit contenir l'identifiant exact, `status:"completed"` et le panier attendu. Une réponse 202 avec `status:"pending"` ne confirme aucun ajout : conserver la même intention et vérifier le panier. Un conflit 409 impose une relecture avant de décider d'un autre geste. Ce mécanisme n'accorde ni autonomie d'achat supplémentaire ni autorisation de paiement.

Une opération enregistrée mais non terminée n'est pas relancée par cette API, même après un crash ou un échec. `pending` peut exiger une réconciliation ; ce statut ne promet pas qu'un worker fonctionne encore. Examiner le panier et le workflow avant toute décision distincte. Ne pas créer une nouvelle intention pour répéter un ajout dont le résultat reste inconnu. Le runner Admin générique ne peut pas invoquer ces wrappers en contournant leurs endpoints.

Ce nouveau parcours exige les providers natifs Redis pour le moteur de workflows et le verrouillage distribué, configurés dans le backend. Une configuration absente, inconnue ou en mémoire est refusée avec 503. Les anciennes routes restent disponibles selon leur contrat antérieur. La rétention configurée est de 24 heures ; elle ne constitue pas une déduplication éternelle après purge. Les reçus et leur contenu initial restent côté serveur. Voir le [contrat natif de conservation](https://docs.medusajs.com/learn/fundamentals/workflows/store-executions).
