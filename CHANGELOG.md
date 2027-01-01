# Manta · Changelog

## 1.1.0-beta.9

### English

- The CLI now installs Medusa 2.25.9 for Manta, Forge and backend-only projects. Keep Core, Dashboard and any optional plugins on the same Manta release.
- The Dashboard and B2B draft editor follow Medusa’s updated date formatting and translated controls. Existing projects should update the Medusa packages together and run their normal migrations before starting the server.

### Français

- Le CLI installe Medusa 2.25.9 pour Manta, Forge et les projets sans storefront. Gardez Core, Dashboard et les plugins optionnels sur la même version de Manta.
- Le Dashboard et les brouillons B2B reprennent le formatage des dates et les commandes traduites de Medusa. Sur un projet existant, mettez à jour les paquets Medusa ensemble puis exécutez les migrations avant de redémarrer le serveur.

## 1.1.0-beta.8

### English

- **Approvals** lets company admins require approval for every purchase, set a per-order limit or manage a monthly budget. Members start without limits.
- A submitted cart stays separate. Keep shopping while it is under review, or edit and resubmit a rejected purchase. After approval, the requester or a company admin can check out.
- **create-manta-app** offers Approvals and optional Stripe checkout in both Manta and Forge.

### Français

- Avec **Approvals**, un administrateur d’entreprise peut demander une validation systématique, fixer un plafond par commande ou définir un budget mensuel. Par défaut, les membres achètent sans plafond.
- Le panier soumis reste séparé. Le membre peut continuer ses achats et corriger une demande refusée avant de la soumettre à nouveau. Après accord, le demandeur ou un administrateur de l’entreprise peut passer commande.
- **create-manta-app** propose Approvals et le paiement Stripe en option dans Manta et Forge.

## 1.1.0-beta.7

### English

- **Sales Proposal** lets you add and remove B2B promotions from Summary → Edit promotions on proposals, quote requests and assistance requests. Saving a change prepares a draft revision. Publish it when the buyer should see the new total.

### Français

- **Sales Proposal** permet d’ajouter ou de retirer une promotion B2B depuis le menu du récapitulatif des propositions, devis et demandes d’assistance. Enregistrer prépare une révision. Publiez-la pour présenter le nouveau total à l’acheteur.

## 1.1.0-beta.6

### English

- **Company checkout** fixes a cart lock conflict in Core that could prevent buyers from starting payment on Medusa 2.25.1. If a buyer already encountered this error, check the [recovery guidance](packages/core/docs/operations.md#resolve-payment-session-conflicts) before retrying.

### Français

- **Paiement d’un panier d’entreprise**. Core corrige un conflit de verrouillage qui pouvait bloquer la création d’une session de paiement avec Medusa 2.25.1. Pour un panier déjà bloqué, consulter la [procédure de reprise](packages/core/docs/operations.md#resolve-payment-session-conflicts) avant de réessayer.

## 1.1.0-beta.5

### English

- **Sales Proposal** lets buyers request a quote or ask for help with a cart. Your team can also send a proposal from a draft. Buyers can request changes, compare versions and check out at the agreed price.
- **Sales** brings drafts and carts together. Install `@mantajs/sales-proposals` to add Proposals, Quote requests and Assistance. For a new store, use `npx create-manta-app@1.1.0-beta.5 --composition sales-proposals`.
- **Medusa 2.25.1** and **Medusa UI 4.3.8** are required for this release. Update the backend and admin together before running migrations.
- **35 languages and regional variants** are available in the admin profile.
- **Breaking Store API change.** Keep `GET /store/b2b/me/companies` for memberships. On company-scoped routes, remove `/companies/{company_id}` from the path and send `X-Manta-Company-Id` instead. Scope caches by customer and company.

### Français

- **Sales Proposal** permet aux acheteurs de demander un devis ou de l’aide depuis leur panier. Votre équipe peut aussi envoyer une proposition depuis un brouillon. L’acheteur peut demander des changements, comparer les versions et commander au prix convenu.
- **Ventes** regroupe les brouillons et les paniers. Installez `@mantajs/sales-proposals` pour ajouter Propositions, Demandes de devis et Assistance. Pour une nouvelle boutique, utilisez `npx create-manta-app@1.1.0-beta.5 --composition sales-proposals`.
- **Medusa 2.25.1** et **Medusa UI 4.3.8** sont requis. Mettez à jour le backend et l’administration ensemble avant les migrations.
- **35 langues et variantes régionales** sont disponibles dans le profil administrateur.
- **Changement incompatible de l’API Store.** Conservez `GET /store/b2b/me/companies` pour lister les entreprises du client. Sur les routes propres à une entreprise, retirez `/companies/{company_id}` du chemin et envoyez son identifiant dans `X-Manta-Company-Id`. Séparez les caches par client et par entreprise.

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
