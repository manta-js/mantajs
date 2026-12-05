# Installer la négociation du Core 1.0.3

[Référence](index.md) · [Installation Core](../installation.md) · [Exploitation](operations.md)

Le moteur fait partie de Core. Ne pas installer ni déclarer séparément `@b2b/proposition-management` avec Core 1.0.3 : cela enregistrerait deux fois les mêmes modules, protections et workflows.

## Préparer l'application

Utiliser une application Medusa 2.23.1 fonctionnelle avec PostgreSQL, son provider de verrouillage et ses configurations région/devise, catalogue, stock, taxe, livraison et paiement. Versions natives exactes : [compatibilité](compatibility.md). Préserver sa configuration File, Redis, CORS et authentification. Node 24.14.1 et npm 11.21.3 sont les outils cibles de la qualification ; le minimum Node déclaré n'atteste pas l'exécution de toutes ses versions.

Les archives ci-dessous sont les fichiers locaux exacts identifiés par le reçu du candidat. Elles servent à la qualification avant publication npm ; aucun accès au monorepo n'est nécessaire.

## Core seul

```sh
npm install --strict-peer-deps "${CORE_ARCHIVE:?Set CORE_ARCHIVE to Core 1.0.3 archive}"
```

Ajouter uniquement Core aux plugins existants :

```ts
plugins: [
  { resolve: "@mantajs/core", options: {} },
]
```

Le service est disponible sans origine d'initiation active ni interface de négociation. Core conserve ses interfaces Company habituelles. Pour un plugin backend propre, consulter [extensions](extensions.md).

## Quotation et/ou Sales Proposals

Pour Quotation seul, installer son archive 1.0.0 et celle de Core ensemble :

```sh
npm install --strict-peer-deps "${CORE_ARCHIVE:?Set CORE_ARCHIVE}" "${QUOTATION_ARCHIVE:?Set QUOTATION_ARCHIVE}"
```

Puis déclarer Core et le plugin installé :

```ts
plugins: [
  { resolve: "@mantajs/core", options: {} },
  { resolve: "@mantajs/quotation", options: {} },
]
```

Pour Sales Proposals seul, remplacer Quotation par `@mantajs/sales-proposals` et utiliser son archive 1.0.0. Pour les deux, installer les trois archives dans la même commande stricte et déclarer les deux plugins une seule fois après Core. Il n'existe aucune entrée de moteur supplémentaire.

```sh
npx medusa db:migrate
npx medusa build
npx medusa start
```

Les menus métier et éditeurs viennent des plugins installés. Chaque origine est refusée si sa capacité manque. Sans réglage persisté, les origines installées autorisent leur initiation ; un réglage `false` explicite reste respecté. Un réglage d'initiation désactivé ne clôt pas les dossiers existants.

## Intégrations facultatives

Company Payment Options et Bank Transfer ajoutent leurs conditions étendues ; ils ne sont pas requis pour une négociation native. Sans eux, la confirmation convertit le draft natif et ne configure aucun PSP. Documents, ses providers et templates applicatifs se configurent séparément selon [Documents](documents.md). La livraison d'une offre par email exige l'activation du module et un provider Notification natif selon [notification](delivery.md). Installer chaque intégration dans une version compatible identifiée par son reçu, sans `--force` ni `--legacy-peer-deps`.

Pour une mise à jour depuis l'ancien moteur, suivre [la procédure de migration](operations.md#passer-du-moteur-séparé-au-core-103). Ne pas appliquer une recette de qualification sur des données de production.
