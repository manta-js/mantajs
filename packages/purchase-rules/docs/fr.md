# Règles d’achat

Candidat local non publié `@mantajs/purchase-rules@1.0.0`, Medusa2.23.1 et Core1.1.0 avec contrat de mutation panier de lancement.

Quantité minimum par produit :1 sans règle. Toutes les variantes du produit sont agrégées. Listes tous B2B, groupes d’entreprises ou entreprises : plus petite valeur explicite applicable, sans priorité par taille de groupe. Le défaut produit/boutique sert uniquement en absence de valeur ciblée. Null hérite ;0 désactive un montant et est interdit pour une quantité.

Montant minimum de commande : aucune contrainte sans règle, devise exacte en unités majeures, marchandises après remises hors taxes/livraison. Le crédit entreprise est un règlement et ne réduit pas cette base. L’exception marchande de panier, versionnée avec acteur et motif, conserve sa priorité montant et ne suit pas le panier vers une autre entreprise.

Admin natif : listes/défauts produit et réglages montant/exception ; minimum, audience, motif et version. L’API refuse les quantités insuffisantes sans correction silencieuse. Les paniers peuvent rester sous le montant minimum jusqu’au checkout. B2C inchangé. La quantité est contrôlée au passage d’achat ; le minimum montant des conversions Draft/propositions reste hors du contrat checkout panier de ce candidat.

[Installation](installation.md), [API](api.md), [données](data.md), [sécurité](security.md), [scénarios](use-cases.md), [limites de qualification](compatibility.md). Les pages techniques sont en anglais. Aucun ancien reçu ni capture historique ne qualifie ce port. Build/archives, migrations, droits révoqués, navigation Admin et deux storefronts restent à recevoir sur le candidat intégré.

La désactivation conserve la lecture des règles et de l’historique, neutralise les valeurs Store avec enabled:false et refuse les nouvelles écritures. Le réglage est persistant et appartient au plugin.
