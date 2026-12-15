# Purchase Rules 1.1.0-alpha.3 — candidat de lancement

Candidat non publié. Archive finale, graphe de dépendances, recette native/navigateur et disponibilité npm attendent le rescellement final. Les anciens reçus ne qualifient pas ces octets.

Le lot de quantité est contrôlé séparément pour chaque variante, sans arrondi ni mélange de variantes ; le montant minimal porte sur les marchandises du panier entreprise, hors taxes, livraison et crédits. Les listes applicables retiennent la plus petite valeur explicite.

Purchase s’enregistre par son chargeur de workflows ; ajoutez son plugin Medusa une seule fois. Ses réglages restent dans le plugin.

Utilisez Medusa2.23.1, Node24.14.1 et npm11.21.3. Dans une application existante, fusionnez les trois politiques ci-dessous dans le package.json de la racine d’installation, conservez les autres politiques, régénérez le lock avec les peers stricts et exécutez séparément les audits production et complet. Les overrides d’un plugin ne corrigent pas son hôte. Un audit production à zéro décrit seulement son lock et sa date, sans garantir les avis futurs ni le graphe de développement.

```json
{
  "overrides": {
    "@medusajs/cloud": {
      "dompurify": "3.5.0"
    },
    "@rushstack/node-core-library": {
      "ajv": "8.20.0"
    },
    "glob@14.0.2": "14.0.6"
  }
}
```

Après confirmation du registre seulement, utilisez la version npm correspondante. Aucun tarball du site n’est proposé à l’installation.

`npm install --strict-peer-deps @mantajs/purchase-rules@1.1.0-alpha.3`

[Installation](../../installation.md) · [API](../../api.md) · [Security](../../security.md) · [Compatibility](../../compatibility.md)

Migration majeure : les anciennes règles produit deviennent des lots hérités appliqués séparément à chaque variante. Un lot de 2 accepte 2/4/6 ; aucun bundle. Les valeurs des seuils et leur sélection sont conservées ; le contrôle couvre aussi le placement Buyer des offres acceptées, sans transfert des dérogations de panier au Draft. [Migration depuis 1.x](../../migration-2.md).
