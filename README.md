# Manta · B2B commerce for Medusa

[English guide](docs/en/index.md) · [Guide en français](docs/fr/index.md) · [1.1.0-beta.2 candidate](CHANGELOG.md)

Manta gives each customer company its own team, prices, shared cart and order history. Run a private B2B portal or let customers switch between personal and company shopping in one store.

Manta permet à chaque entreprise cliente de gérer son équipe et de retrouver ses tarifs, son panier partagé et ses commandes. Choisissez un portail B2B privé ou une boutique mixte pour les achats personnels et professionnels.

The beta 2 candidate gives new applications a public npm registry lockfile for reproducible installs with `npm ci`. [Apply the dependency fix to a beta 1 project](docs/en/compatibility.md#beta-1).

La version candidate bêta 2 fournit aux nouvelles applications un fichier de verrouillage pour le registre public npm. La commande `npm ci` réinstalle les versions enregistrées. [Appliquer le correctif à un projet bêta 1](docs/fr/compatibility.md#beta-1).

## Start a project · Créer un projet

Use Node.js 24, npm and Git. Choose Docker for PostgreSQL and Redis, or [prepare both services](docs/en/start.md). With Medusa 2.23.1, avoid `dist` anywhere in the project path.

Utilisez Node.js 24, npm et Git. Choisissez Docker pour PostgreSQL et Redis ou [préparez les deux services](docs/fr/start.md). Avec Medusa 2.23.1, évitez `dist` dans le chemin du projet.

```sh
npx create-manta-app
```

The command uses the default version on npm. [Test the beta 2 candidate locally](packages/create-manta-app/README.md). La commande utilise la version par défaut du registre npm. [Tester la candidate bêta 2 en local](packages/create-manta-app/README.md).

Choose **Manta** or **Forge** to try a company order. Both storefronts use the same Medusa backend. You can also create a project without a storefront.

Choisissez **Manta** ou **Forge** pour tester une commande entreprise. Les deux boutiques utilisent le même backend Medusa. Vous pouvez aussi créer un projet sans boutique.

| Beta 2 | English | Français |
| --- | --- | --- |
| [create-manta-app](packages/create-manta-app/) | [Place your first order](docs/en/quickstart.md) | [Passer la première commande](docs/fr/quickstart.md) |
| [@mantajs/core](packages/core/) | [Manage company access](docs/en/companies-access.md) | [Gérer les accès entreprise](docs/fr/companies-access.md) |
| [@mantajs/dashboard](packages/dashboard/) | [Merchant administration](docs/en/administration.md) | [Administration marchand](docs/fr/administration.md) |

The creator installs Core and Dashboard. Experimental extensions remain on `dev`.

Le créateur installe Core et Dashboard. Les extensions expérimentales restent sur `dev`.

[Core walkthroughs](docs/en/recipes.md) · [Cas pratiques](docs/fr/recipes.md) · [Documentation](docs/README.md) · [MIT](LICENSE)
