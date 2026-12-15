# Règles d’achat

Candidat local non publié `@mantajs/purchase-rules@1.1.0-alpha.3`, Medusa2.23.1 et Core 1.1.0-alpha.3 candidate avec contrat de mutation panier de lancement.

Lot par variante :1 sans règle. Un lot de2 accepte2/4/6 et refuse3 ; un lot de32 accepte32/64. Deux variantes ne se compensent jamais. Les règles produit existantes deviennent des lots hérités par chaque variante ; un défaut explicite de variante remplace cet héritage. Listes tous B2B, groupes d’entreprises ou entreprises : plus petite valeur explicite applicable, sans priorité par taille de groupe. Le défaut produit/boutique sert uniquement en absence de valeur ciblée. Null hérite ;0 désactive un montant et est interdit pour une quantité.

Montant minimum de commande : aucune contrainte sans règle, devise exacte en unités majeures, marchandises après remises hors taxes/livraison. Le crédit entreprise est un règlement et ne réduit pas cette base. L’exception marchande de panier, versionnée avec acteur et motif, conserve sa priorité montant et ne suit pas le panier vers une autre entreprise.

Admin natif : listes/défauts produit et réglages montant/exception ; lot ou montant, audience, motif et version. L’API refuse les quantités non multiples sans arrondi ni correction silencieuse. Prix et stocks restent unitaires. Les paniers peuvent rester sous le montant minimum jusqu’au checkout. B2C inchangé. Quantités et minimum montant sont contrôlés au checkout Company et au placement Store d’une offre négociée acceptée, avant stock, paiement et conversion du véritable Draft natif. Une dérogation de panier ne s’applique jamais à ce Draft.

[Installation](installation.md), [API](api.md), [données](data.md), [sécurité](security.md), [scénarios](use-cases.md), [limites de qualification](compatibility.md). Les pages techniques sont en anglais. Aucun ancien reçu ni capture historique ne qualifie ce port. Build/archives, migrations, droits révoqués, navigation Admin et deux storefronts restent à recevoir sur le candidat intégré.

La désactivation conserve la lecture des règles et de l’historique, neutralise les valeurs Store avec enabled:false et refuse les nouvelles écritures. Le réglage est persistant et appartient au plugin.

Migration majeure 2.0 : les anciennes règles produit deviennent des lots hérités appliqués séparément à chaque variante. Un lot de 2 accepte 2/4/6 par variante ; un total de deux variantes à une unité ne suffit plus. Une quantité de 3, auparavant supérieure au minimum de 2, ne respecte plus le lot de 2. Les données et historiques restent conservés ; aucun arrondi, bundle ou regroupement de variantes. Les valeurs et règles de sélection des seuils de montant sont conservées ; leur contrôle couvre désormais aussi le placement Buyer d’une offre acceptée. [Guide de migration](migration-2.md).


Dans **Settings → Purchase rules**, les lots et minimums ciblés restent séparés des défauts de montant et des exceptions de panier. Les produits, variantes, entreprises et groupes se sélectionnent par nom ; les variantes affichent aussi leur SKU. Pour une exception, rechercher le panier d'entreprise par entreprise ou acheteur, puis sélectionner un panier non terminé : sa devise est reprise automatiquement. Aucun identifiant d'entreprise ou de panier n'est à recopier. Les droits natifs sur ces ressources restent contrôlés ; une cible devenue inaccessible est signalée. Le motif, la version et l'acteur restent tracés pour chaque modification. Une exception de montant ne supprime jamais le multiple de quantité.

## Offres acceptées et placement Draft


L'accord commercial d'un Buyer ne passe aucune commande. Lors du placement Store d'une offre négociée acceptée, Core appelle les hooks Draft typés de Purchase Rules avant paiement, stock et conversion. Les règles s'appliquent à l'Admin de Company comme à l'Employee. Les quantités natives brutes deviennent des entiers sûrs ; les variantes différentes ne se cumulent jamais. Le minimum utilise le montant marchandises natif exact après remises, hors taxes et livraison, avec les mêmes cibles boutique, Company et groupes que le panier. Une dérogation liée à un panier ne s'applique jamais à un Draft.

Purchase Rules ne renvoie aucun reçu financier et ne peut donc autoriser seul une commande Employee. Approvals conserve son propre rôle. La désactivation globale arrête les contrôles sans accorder de droit d'achat. Une reprise de finalisation d'un Order déjà converti conserve les reçus initiaux et ne constitue pas un nouveau contrôle d'achat.

Les workflows manuels Admin d'un marchand User et les modules backend de confiance restent des opérations privilégiées explicites. Ils n'empruntent ni l'identité ni l'autonomie d'un Buyer Store. Aucune acceptation fictive et aucun identifiant de Draft déguisé en panier ne sont créés pour ces opérations.
