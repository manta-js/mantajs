# Commandes de l’entreprise

[Sales Proposal](https://mantajs.com/fr/docs/plugins/sales-proposals/) réunit propositions, devis et assistance. [Approvals](https://mantajs.com/fr/docs/plugins/approvals/) permet aux administrateurs de définir les règles d’achat. Les deux plugins et Stripe en mode test sont présélectionnés. Utilisez `--composition core --no-stripe` pour garder uniquement Core et Dashboard.

[Guide français](index.md) · [English](../en/orders.md)

Retrouvez une commande côté acheteur et côté marchand.

## Retrouver la commande

1. Sélectionnez l’entreprise propriétaire du panier. Ouvrez **Commandes** et sélectionnez le numéro de commande.
2. Comparez les articles, les quantités, les adresses, la livraison et le total. Une modification ultérieure de l’adresse dans la fiche entreprise ne change pas cette commande.
3. Dans le Dashboard, ouvrez les commandes de l’entreprise. Vérifiez le numéro, l’entreprise et le montant avant toute intervention.

## Qui a passé commande ?

Dans l’exemple de Northstar Sports, Karim prépare le panier avec deux paires de Skyline Runner à 60 € la paire. Alice confirme la commande. Manta conserve la trace des deux actions. Le sous-total est de 120 € hors taxes et livraison. La commande figure dans l’historique de l’entreprise et reste absente des historiques personnels des deux acheteurs.

## Vérifier une commande incertaine

Si la page de confirmation ne charge pas, rouvrez l’historique de l’entreprise avant toute nouvelle tentative. Indiquez au marchand l’entreprise, l’heure approximative et le montant pour qu’il vérifie la commande et le paiement dans Medusa. Attendez sa confirmation avant tout nouveau paiement.
