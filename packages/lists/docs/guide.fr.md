# Wishlists personnelles, listes d’entreprise et Product lists

Les listes conservent des références de variantes et des quantités entières positives. Elles ne figent pas de prix et ne réservent pas de stock. Une boutique connectée utilise le contexte d’achat courant lors du transfert vers un panier.

Dans le compte personnel, le catalogue propose un cœur et l’entrée Wishlist. Dans le compte entreprise, l’action est Save to list. Les identifiants techniques des scopes restent inchangés.

## Choisir le propriétaire

Connectez-vous avant d’utiliser les listes. Dans votre espace personnel, chaque liste appartient à votre compte Customer. Dans un espace entreprise, les listes sont partagées entre tous les acheteurs actuellement actifs de cette entreprise. L’accès à une entreprise ne donne pas accès à une autre. Le partage invité et les liens publics ne sont pas pris en charge.

Par exemple, Alex Morgan peut conserver une liste personnelle « Équipement de course » et une liste « Réassort mensuel » partagée avec ses collègues de Northstar Sports. Ces exemples sont fictifs ; leurs propriétaires restent distincts.

## Créer et gérer plusieurs listes

Dans une boutique intégrée à Lists, ouvrez Listes dans l’espace voulu, créez une liste avec un titre, puis ajoutez des variantes et des quantités. Une intégration sur la fiche produit peut également enregistrer une variante dans une liste existante. Vous pouvez renommer une liste, modifier les quantités et supprimer des lignes ou la liste entière.

Une variante active apparaît une seule fois dans une liste. Modifiez sa quantité plutôt que de l’ajouter en double. Les quantités sont des entiers de 1 à 10 000. Une variante supprimée ou indisponible peut rester enregistrée ; son ajout au panier échoue si les contrôles natifs courants la refusent.

## Ajouter la sélection ou toute la liste

Sélectionnez les lignes souhaitées et utilisez l’action correspondante, ou ajoutez la liste entière. Une sélection vide et des références extérieures à cette liste sont refusées. La destination doit être votre panier personnel actif ou le panier actif de l’entreprise sélectionnée, dans le canal de vente courant.

Le workflow panier natif recalcule les prix et vérifie les disponibilités et les règles d’achat. Lists ne transmet jamais un prix unitaire figé. Le transfert laisse la liste source intacte. L’application doit afficher l’échec natif, sans annoncer un succès partiel. Pour les gestes pouvant être repris, utiliser les intentions de panier : conserver le même UUID si la réponse est perdue et rapprocher tout état pending avant un nouveau geste. Deux gestes distincts restent additifs ; l’ancien endpoint ne déduplique pas les reprises.

## Utiliser les modèles marchands

Les Product lists publiées apparaissent dans leur propre catalogue, dans le compte entreprise. Ajoutez une sélection ou la liste entière au panier de cette entreprise, ou copiez-la dans une nouvelle liste d’entreprise si cet usage est activé. Elles ne sont pas accessibles dans le compte personnel, y compris par lecture directe, copie ou transfert au panier.

La copie possède son propre propriétaire, son titre et ses lignes. Les modifications ultérieures du modèle ou de la liste source ne mettent pas les copies à jour. Les modèles sont en lecture seule pour les clients ; le marchand contrôle leur contenu et leur publication. Les brouillons restent masqués dans les API Store.

## Gérer les listes dans l’Admin

Ouvrez `/app/company-lists` pour les listes d’entreprise ou `/app/product-lists` pour les listes préparées par le marchand. La route compatible `/app/lists` conserve ses permissions tous contextes existantes. La table présente tous les types de listes, les noms des propriétaires et la publication des modèles. Recherchez un titre ou un identifiant de liste, filtrez par type/publication/entreprise, puis par client dans le contexte personnel. Les listes et les options de propriétaires sont chargées par pages de vingt. Les propriétaires sont du texte simple ; ouvrir une ligne ouvre sa liste. Sélectionnez les listes personnelles avant d’ajouter un filtre client. Effacer tous les filtres revient à la première page des résultats.

Créez une liste personnelle, une liste d’entreprise ou un modèle dans le panneau natif. La fiche affiche les références actuelles des produits et variantes, leur SKU et leur quantité. Modifiez le titre, ajoutez des produits, changez les quantités, retirez des lignes et publiez ou dépubliez les modèles. Une confirmation native précède la suppression. Les copies et les paniers existants restent indépendants.

## Activer les usages souhaités

Dans `/app/settings/lists`, quatre interrupteurs indépendants contrôlent Lists globalement, les listes personnelles, les listes d’entreprise et les modèles marchands. Une désactivation conserve les listes et leurs articles ; leur gestion marchande reste disponible.

Un modèle publié peut encore être ajouté directement au panier si les modèles sont activés alors que les listes d’entreprise sont désactivées. Sa copie exige également l’activation des listes d’entreprise. La désactivation globale ferme tous les usages Store sans réinitialiser les trois autres réglages.

Les accès marchands utilisent les permissions natives `store:read` et `store:update` selon l’action. Les sélecteurs natifs de propriétaires et de variantes conservent leurs permissions de lecture. Les contrats et les refus sont détaillés dans la [référence API](api.md).

Pour les reprises réseau, utiliser [les intentions de panier](cart-intents.md) : même UUID pour le même geste, aucun succès sur202 pending, pas de retour automatique vers `/cart`. Deux gestes distincts restent additifs.
