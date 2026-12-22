# Manta · Changelog

## 1.1.0-beta.5

**35 Admin languages and regional variants.** Choose your language in your profile. Core, Dashboard and Sales Desk follow that choice. Storefront content stays unchanged.

**B2B navigation.** Expand **Sales** to find **Drafts**, **Carts** and, with Sales Desk installed, **Proposals**, **Quote requests** and **Assistance**. **Orders** opens the order list directly.

**New optional plugin.** Sales Desk groups merchant proposals, quote requests and requests for help with a cart. Each view follows your store settings. Core and Dashboard remain the default. To include Sales Desk, run `npx create-manta-app@1.1.0-beta.5 my-store --composition sales-desk`.

**From cart to order.** Convert a cart or draft to a proposal, include an optional note and expiry, and choose whether to notify the buyer by email. Manta and Forge flag offers ready for review. Buyers can compare past versions and check out at the agreed price. Order activity starts at checkout with the final total.

**Breaking change · Store API**

Read the customer’s memberships with `GET /store/b2b/me/companies`. For company operations, remove the company segment from Store paths and send the selected ID in `X-Manta-Company-Id`. Include the company ID in your client cache keys and refresh data when switching companies. Keep Admin resource URLs unchanged.

**35 langues et variantes régionales.** Sélectionnez votre langue dans votre profil pour le Dashboard, Core et Sales Desk. Ce choix ne modifie pas la boutique.

**Navigation B2B.** Dépliez **Ventes** pour retrouver **Brouillons**, **Paniers** et, avec Sales Desk, **Propositions**, **Demandes de devis** et **Assistance**. **Commandes** ouvre directement la liste des commandes.

**Nouveau plugin facultatif.** Sales Desk regroupe les propositions du marchand, les demandes de devis et les demandes d’aide sur un panier. Chaque vue suit les réglages de la boutique. Par défaut, le CLI installe Core et Dashboard. Pour inclure Sales Desk, lancez `npx create-manta-app@1.1.0-beta.5 ma-boutique --composition sales-desk`.

**Du panier à la commande.** Transformez un panier ou un brouillon en proposition. Ajoutez un message et une échéance si nécessaire, puis choisissez de notifier ou non l’acheteur par e-mail. Manta et Forge signalent les offres à examiner. L’acheteur retrouve les versions précédentes et passe commande au prix convenu. L’historique de la commande commence à sa validation avec le montant final.

**Rupture de compatibilité · API Store**

Listez les entreprises du client avec `GET /store/b2b/me/companies`. Pour les opérations en entreprise, retirez le segment entreprise des chemins Store et envoyez son identifiant dans `X-Manta-Company-Id`. Incluez cet identifiant dans les clés de cache et rechargez les données au changement d’entreprise. Les URL des ressources Admin restent inchangées.

## 1.1.0-beta.4

New Manta and Forge projects include a short storefront guide for the generated workspace. The starter templates now exclude internal quality policies. Existing projects keep their files and configuration.

Les nouveaux projets Manta et Forge incluent un guide adapté à la boutique générée. Les modèles excluent les fichiers internes de contrôle qualité. Les projets existants conservent leurs fichiers et leur configuration.

## 1.1.0-beta.3

Open a B2B price list and read **Targeting** below the dates. Leave both Companies and Company groups empty to make the price list available to all companies. Product, currency and date conditions still apply. For a promotion, check **Who can use this code?** below Campaign. Product conditions appear separately. For more than five named companies, expand the list or search by name.

Product thumbnails now work with local sample catalog paths. Newly seeded stores use relative image paths.

Dans une liste de prix B2B, consultez le ciblage sous les dates. Laissez les entreprises et les groupes vides pour proposer le tarif à toutes les entreprises. Les conditions de produit, de devise et de date restent applicables. Dans une promotion, retrouvez les bénéficiaires sous la campagne et les conditions sur les produits dans la colonne principale. Au-delà de cinq entreprises, dépliez la liste ou cherchez un nom.

Les vignettes du catalogue de démonstration utilisent désormais des chemins relatifs dans les nouvelles boutiques.

## 1.1.0-beta.2 · 2026-12-16

The creator, Core and Dashboard target the same version for Medusa 2.23.1. New projects use a public npm registry lockfile and `npm ci`. The application pins `semver@7.8.6` for `@rushstack/node-core-library`. [Apply the fix to an existing beta 1 project](docs/en/compatibility.md#beta-1).

Le créateur, Core et Dashboard ciblent la même version pour Medusa 2.23.1. Les nouveaux projets utilisent un fichier de verrouillage pour le registre public npm et la commande `npm ci`. L’application fixe `semver@7.8.6` pour `@rushstack/node-core-library`. [Appliquer le correctif à un projet bêta 1 existant](docs/fr/compatibility.md#beta-1).

## 1.1.0-beta.1

`create-manta-app`, `@mantajs/core` and `@mantajs/dashboard` share version `1.1.0-beta.1` for Medusa 2.23.1.

- Create a company-only or mixed store with Manta or Forge, or install the backend and Dashboard without a storefront.
- Review company applications, invite buyers and manage Admin and Member access per company.
- Assign company prices, share a cart, place a test order and check its attribution in the merchant Dashboard.

[Quickstart](docs/en/quickstart.md) · [Release notes](https://mantajs.com/docs/changelog/)

### Français

Le créateur d’application, Core et Dashboard partagent la version `1.1.0-beta.1` pour Medusa 2.23.1.

- Créez une boutique B2B ou mixte avec Manta ou Forge, ou installez le backend et le Dashboard sans boutique.
- Examinez les demandes des entreprises, invitez les acheteurs et gérez les rôles Admin et Membre dans chaque entreprise.
- Attribuez des tarifs entreprise, partagez un panier, passez une commande de test et vérifiez son attribution dans le Dashboard du marchand.

[Démarrage](docs/fr/quickstart.md) · [Notes de version](https://mantajs.com/fr/docs/changelog/)

[Previous changelog · Historique antérieur](https://github.com/manta-js/mantajs/blob/c7738fa072d18ed36e95f5aa06590174c586d0ef/CHANGELOG.md)
