# Panier partagé et passage de commande

[Sales Proposal](https://mantajs.com/fr/docs/plugins/sales-proposals/) réunit propositions, devis et assistance. [Approvals](https://mantajs.com/fr/docs/plugins/approvals/) permet aux administrateurs de définir les règles d’achat. Les deux plugins et Stripe en mode test sont présélectionnés. Utilisez `--composition core --no-stripe` pour garder uniquement Core et Dashboard.

[Guide français](index.md) · [English](../en/purchasing.md)

Préparez vos achats avec un collègue et vérifiez le total avant de commander.

## Travailler sur le même panier

Dans cet exemple, Karim, Membre de Northstar Sports, ajoute deux paires de Skyline Runner à 60 € la paire au panier partagé. Alice, Admin, actualise le panier, vérifie le sous-total de 120 € hors taxes et livraison, puis confirme la commande. Par défaut, un membre peut commander sans plafond. Avec Approvals, un administrateur peut exiger son accord avant la commande. Les mêmes tarifs d’entreprise et conditions de stock, de livraison et de paiement s’appliquent aux deux acheteurs.

## Deux paniers et un seul budget

Quand vous demandez un accord, le panier soumis reste figé. Le prochain article ajouté depuis le catalogue va dans un autre panier. Les deux paniers partagent le plafond mensuel du membre dans cette entreprise.

S’il reste 200 €, deux paniers de 200 € peuvent sembler éligibles. La première session de paiement réserve ce montant. Le second achat nécessite alors un accord, sauf si la réservation est libérée. Ni la demande ni son approbation ne réservent de montant. Un administrateur peut autoriser un dépassement. Même s’il règle la commande, la dépense reste attribuée au membre.

[Consulter le détail des dépenses](https://mantajs.com/fr/docs/plugins/approvals/#shared-budget)

## Préparer l’achat

1. Connectez-vous et sélectionnez l’entreprise dans le sélecteur d’espace Manta. Vérifiez son nom avant d’ajouter des produits.
2. Sélectionnez une variante, vérifiez son prix, choisissez une quantité et ajoutez-la au panier.
3. Contrôlez les adresses de facturation et de livraison, la devise, l’e-mail de contact et le téléphone de livraison.
4. Poursuivez avec la livraison et le paiement, vérifiez les totaux et passez la commande. Le fournisseur de paiement configuré dans votre environnement détermine cette étape.

La finalisation exige un e-mail de contact valide et un téléphone de livraison renseigné. Indiquez ces coordonnées dans le panier, même si un collègue passe la commande. Le contact n’est pas déduit silencieusement de la personne qui clique pour commander.

Un panier ouvert ne fige pas les conditions commerciales. Avant la finalisation, Manta actualise les prix entreprise applicables. Relisez le total courant, la livraison et l’état du paiement avant de confirmer. Seule la commande passée conserve ses prix historiques.

Résultat attendu : la liste de commandes de l’entreprise contient la nouvelle commande. Elle conserve l’identité de l’entreprise, les adresses et l’attribution au moment de la commande. Une modification ultérieure d’adresse ne réécrit pas cette commande.

## Si la validation s’interrompt

Actualisez le panier et les commandes entreprise avant de passer une autre commande. Une réponse perdue ne prouve pas l’échec de la finalisation. Si l’accès est refusé, vérifiez l’entreprise sélectionnée et demandez au marchand de contrôler le statut entreprise et le rattachement. Pour un panier bloqué ou transféré, le marchand vérifie l’état de préparation.

[Retrouver votre commande entreprise](orders.md)
