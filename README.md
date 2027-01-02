# Manta · B2B commerce for Medusa

[English](https://mantajs.com/docs/) · [Français](https://mantajs.com/fr/docs/) · [Live demo](https://mantajs.com/demo/) · [1.1.0-beta.9](CHANGELOG.md) · [MIT](LICENSE)

Run a B2B portal or combine personal and company purchases in one Medusa store. Buyers can reorder, negotiate a quote and submit a purchase for internal approval without losing their current cart.

Créez un portail B2B ou réunissez achats personnels et professionnels sur Medusa. Un acheteur peut repasser commande, négocier un devis et soumettre un achat à son entreprise tout en poursuivant ses achats.

![A merchant reviews an offer and its revisions in the Manta dashboard](https://mantajs.com/docs/images/sales-desk/en-details.png)

With Approvals, all carts for one member in a company [share a monthly budget](https://mantajs.com/docs/plugins/approvals/#shared-budget). A payment session reserves funds. A pending request does not.

Avec Approvals, les paniers d’un membre dans une entreprise [partagent le même budget mensuel](https://mantajs.com/fr/docs/plugins/approvals/#shared-budget). La session de paiement réserve le montant. Une demande en attente laisse le budget disponible.

## Start a project · Créer un projet

Use Node.js 24, npm and Git. Choose Docker or supply PostgreSQL and Redis. This release targets Medusa 2.25.9.

Utilisez Node.js 24, npm et Git. Choisissez Docker ou connectez PostgreSQL et Redis. Cette version cible Medusa 2.25.9.

```sh
npx create-manta-app@1.1.0-beta.9.1 my-shop
```

Choose Manta or Forge. Sales Proposal, Approvals and Stripe test support are preselected. Use Space to toggle options. For Core and Dashboard alone, add `--composition core --no-stripe`.

Choisissez Manta ou Forge. Sales Proposal, Approvals et Stripe en mode test sont présélectionnés. Utilisez Espace pour modifier la sélection. Pour garder uniquement Core et Dashboard, ajoutez `--composition core --no-stripe`.

| Package | English | Français |
| --- | --- | --- |
| [create-manta-app](packages/create-manta-app/) | [Install](https://mantajs.com/docs/start/) | [Installer](https://mantajs.com/fr/docs/start/) |
| [Core](packages/core/) | [Company accounts](https://mantajs.com/docs/companies-access/) | [Comptes entreprise](https://mantajs.com/fr/docs/companies-access/) |
| [Dashboard](packages/dashboard/) | [Merchant workspace](https://mantajs.com/docs/administration/) | [Espace marchand](https://mantajs.com/fr/docs/administration/) |
| [Sales Proposal](packages/sales-proposals/) | [Quotes and assistance](https://mantajs.com/docs/plugins/sales-proposals/) | [Devis et assistance](https://mantajs.com/fr/docs/plugins/sales-proposals/) |
| [Approvals](packages/approvals/) | [Spending limits](https://mantajs.com/docs/plugins/approvals/) | [Plafonds d’achat](https://mantajs.com/fr/docs/plugins/approvals/) |

## Try a purchase · Tester un achat

As company admin, set a member’s monthly budget to €500. Two successive €300 purchases trigger review on the second one. The admin can approve and pay, or reject with a reason. The member can edit the rejected cart without changing the new one.

Comme administrateur de l’entreprise, fixez le budget mensuel d’un membre à 500 €. Après un achat de 300 €, un second achat de 300 € nécessite un accord. L’administrateur peut approuver et payer ou motiver un refus. Le membre peut corriger le panier refusé sans modifier son nouveau panier.

[Developer guides](docs/README.md) · [Manta MCP](https://mantajs.com/docs/mcp) · [LLM index](https://mantajs.com/docs/llms.txt)
