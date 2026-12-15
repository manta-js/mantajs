# Company Credit 1.1.0-alpha.3 — candidat de lancement

Candidat non publié. Archive finale, graphe de dépendances, recette native/navigateur et disponibilité npm attendent le rescellement final. Les anciens reçus ne qualifient pas ces octets.

Un compte par entreprise et devise finance une sélection explicite de crédit natif du panier. La sélection est une estimation ; le checkout réserve puis débite une seule fois. La désactivation des nouvelles sélections conserve le règlement de celles déjà choisies.

Enregistrez le plugin Medusa et companyCreditExtension depuis @mantajs/company-credit/workflows dans Core options.extensions. Le retrait du contributeur d’un crédit marqué bloque le checkout ; restaurez-le ou retirez la sélection avant désinstallation.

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

`npm install --strict-peer-deps @mantajs/company-credit@1.1.0-alpha.3`

[Installation](../../installation.md) · [API](../../api.md) · [Security](../../security.md) · [Compatibility](../../compatibility.md)
