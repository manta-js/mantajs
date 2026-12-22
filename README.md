# Manta · B2B commerce for Medusa

[English guide](docs/en/index.md) · [Guide en français](docs/fr/index.md) · [1.1.0-beta.5](CHANGELOG.md)

Manta gives each customer company its own team, prices, shared cart and order history. Run a private B2B portal or let customers switch between personal and company shopping in one store.

Manta permet à chaque entreprise cliente de gérer son équipe et de retrouver ses tarifs, son panier partagé et ses commandes. Choisissez un portail B2B privé ou une boutique mixte pour les achats personnels et professionnels.

Sales Desk groups merchant proposals, quote requests and requests for help with a cart. Each view follows your store settings. Core and Dashboard remain the default. To include Sales Desk, run `npx create-manta-app@1.1.0-beta.5 my-store --composition sales-desk`.

Sales Desk regroupe les propositions du marchand, les demandes de devis et les demandes d’aide sur un panier. Chaque vue suit les réglages de la boutique. Par défaut, le CLI installe Core et Dashboard. Pour inclure Sales Desk, lancez `npx create-manta-app@1.1.0-beta.5 ma-boutique --composition sales-desk`.

## Start a project · Créer un projet

Use Node.js 24, npm and Git. Choose Docker for PostgreSQL and Redis, or [prepare both services](docs/en/start.md). With Medusa 2.25.1, avoid `dist` anywhere in the project path.

Utilisez Node.js 24, npm et Git. Choisissez Docker pour PostgreSQL et Redis ou [préparez les deux services](docs/fr/start.md). Avec Medusa 2.25.1, évitez `dist` dans le chemin du projet.

```sh
npx create-manta-app
```

To pin this release, run `npx create-manta-app@1.1.0-beta.5`. [CLI options](packages/create-manta-app/README.md).

Pour installer précisément cette version, utilisez `npx create-manta-app@1.1.0-beta.5`. [Guide de démarrage](docs/fr/start.md).

Choose **Manta** or **Forge** to try a company order. Both storefronts use the same Medusa backend. You can also create a project without a storefront.

Choisissez **Manta** ou **Forge** pour tester une commande entreprise. Les deux boutiques utilisent le même backend Medusa. Vous pouvez aussi créer un projet sans boutique.

| Beta 4 | English | Français |
| --- | --- | --- |
| [create-manta-app](packages/create-manta-app/) | [Place your first order](docs/en/quickstart.md) | [Passer la première commande](docs/fr/quickstart.md) |
| [@mantajs/core](packages/core/) | [Manage company access](docs/en/companies-access.md) | [Gérer les accès entreprise](docs/fr/companies-access.md) |
| [@mantajs/dashboard](packages/dashboard/) | [Merchant administration](docs/en/administration.md) | [Administration marchand](docs/fr/administration.md) |
| [@mantajs/sales-proposals](packages/sales-proposals/) | Manage quotes and prepared orders | Gérer les devis et les commandes préparées |

[Core walkthroughs](docs/en/recipes.md) · [Cas pratiques](docs/fr/recipes.md) · [Documentation](docs/README.md) · [MIT](LICENSE)
