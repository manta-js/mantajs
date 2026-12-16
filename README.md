# Manta · B2B commerce for Medusa

[English guide](docs/en/index.md) · [Guide en français](docs/fr/index.md) · [1.1.0-beta.1](CHANGELOG.md)

Manta gives each customer company its own team, prices, shared cart and order history. Run a private B2B portal or let customers switch between personal and company shopping in one store.

Manta permet à chaque entreprise cliente de gérer son équipe et de retrouver ses tarifs, son panier partagé et ses commandes. Choisissez un portail B2B privé ou une boutique mixte pour les achats personnels et professionnels.

## Start a project · Créer un projet

Use Node.js 24, npm and Git. Choose Docker for PostgreSQL and Redis, or [prepare both services](https://mantajs.com/docs/start/). With Medusa 2.23.1, avoid `dist` anywhere in the project path.

Utilisez Node.js 24, npm et Git. Choisissez Docker pour PostgreSQL et Redis ou [préparez les deux services](https://mantajs.com/fr/docs/start/). Avec Medusa 2.23.1, évitez `dist` dans le chemin du projet.

```sh
npx create-manta-app
```

Choose **Manta** or **Forge** to try a company order. Both storefronts use the same Medusa backend. You can also create a project without a storefront.

Choisissez **Manta** ou **Forge** pour tester une commande entreprise. Les deux boutiques utilisent le même backend Medusa. Vous pouvez aussi créer un projet sans boutique.

| Beta 1 | English | Français |
| --- | --- | --- |
| [create-manta-app](packages/create-manta-app/) | [Place your first order](docs/en/quickstart.md) | [Passer la première commande](docs/fr/quickstart.md) |
| [@mantajs/core](packages/core/) | [Manage company access](https://mantajs.com/docs/companies-access/) | [Gérer les accès entreprise](https://mantajs.com/fr/docs/companies-access/) |
| [@mantajs/dashboard](packages/dashboard/) | [Merchant administration](https://mantajs.com/docs/administration/) | [Administration marchand](https://mantajs.com/fr/docs/administration/) |

The creator installs Core and Dashboard. Experimental extensions remain on [dev](https://github.com/manta-js/mantajs/tree/dev/packages).

Le créateur installe Core et Dashboard. Les extensions expérimentales restent sur [dev](https://github.com/manta-js/mantajs/tree/dev/packages).

[Interactive tutorial](https://mantajs.com/learn/) · [Tutoriel interactif](https://mantajs.com/fr/learn/) · [Documentation](docs/README.md) · [MIT](LICENSE)
