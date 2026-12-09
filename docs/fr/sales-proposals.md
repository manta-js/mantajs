---
title: "Sales Proposals"
lang: "fr"
publicURL: "https://mantajs.com/fr/docs/sales-proposals/"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
markdownURL: "https://mantajs.com/fr/docs/sales-proposals.md"
---

# Sales Proposals

Source: https://mantajs.com/fr/docs/sales-proposals/

Permettez à votre équipe marchande de préparer une offre pour un acheteur entreprise. Sales Proposals rend le brouillon natif accessible à cet acheteur pour discussion ou acceptation, avec le moteur de négociation commun de Core. Installez le plugin, puis suivez la recette liée pour confirmer la même commande native sans confondre acceptation et paiement.

<a id="installation"></a>
## Installer et enregistrer

Partez d’une application Medusa 2.23.1 fonctionnelle avec Core 1.0.5 et Sales Proposals 1.0.0. Ce plugin est une façade métier : il ajoute ses points d’entrée et ses écrans au moteur de négociation de Core. Node 24 a servi à la qualification. Avant de migrer une application existante, sauvegardez sa base et conservez sa configuration et son lockfile (le fichier qui fixe les versions des dépendances).

```bash
npm install --strict-peer-deps @mantajs/core@1.0.5 @mantajs/sales-proposals@1.0.0
```

Ajoutez ces entrées au tableau plugins existant dans medusa-config.ts. Gardez une seule déclaration de Core.

```typescript
plugins: [
  // Preserve your other plugins.
  { resolve: "@mantajs/core", options: {} },
  { resolve: "@mantajs/sales-proposals", options: {} },
],
```

```bash
npx medusa db:migrate
npx medusa build
npx medusa develop
```

Ne déclarez pas @b2b/proposition-management à côté de Core : cela dupliquerait les modules communs. Dashboard 1.0.4 est facultatif ; configurez-le avec la fonction withB2BDashboard décrite dans son guide d’installation. La génération PDF, l’envoi des e-mails et la configuration des prestataires de paiement restent à la charge de votre application.

<a id="api"></a>
## API et autorisations

L’API Admin sert aux opérations marchandes : authentifiez un utilisateur Medusa natif (User) avec une session ou un jeton Bearer. L’API Store sert à la boutique côté client : authentifiez le client Medusa (Customer) et envoyez une clé API publiable. Ce client doit toujours être acheteur actif (Buyer) de l’entreprise (Company) indiquée dans l’URL. Une fiche de contact ou son identifiant ne suffit pas pour accéder à l’API Store.

```bash
curl --fail-with-body "$BACKEND_URL/admin/b2b/sales-proposals?limit=20&offset=0" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

Définissez BACKEND_URL avec l’URL du backend Medusa et ADMIN_TOKEN avec le jeton d’authentification marchand. La liste renvoie propositions et la collection nommée du plugin, count (le total correspondant), offset (le nombre d’éléments sautés) et limit (la taille de page). Ajoutez /:id pour le détail ou /:id/print pour les données imprimables. Ce point d’entrée renvoie du JSON ; votre application assure le rendu PDF.

Lisez le [contrat de négociation Core](https://mantajs.com/releases/core/1.0.5/r2/docs/negotiation/api.md) avant d’écrire une action. revision est la version de l’offre commerciale ; draft_version est celle du brouillon natif observé avant partage. Pour un transfert de panier, fingerprint identifie l’état du panier renvoyé par la prévisualisation. Utilisez les valeurs reçues au lieu de les inventer. Une clé d’idempotence identifie une tentative de transfert : ne la réutilisez qu’avec son intention et son corps initiaux. Le rattachement actuel à l’entreprise est revérifié lors des reprises.

L’annulation d’une demande de devis client est définitive : le brouillon natif et l’historique sont conservés, mais la demande ne peut plus être rouverte ni confirmée. L’acceptation (confirmed) est distincte du paiement, dont l’état provient de la commande Medusa native (Order). L’accès depuis une autre entreprise ou par un acheteur révoqué est refusé. Après un conflit, relisez l’état et les conditions modifiées avant de décider d’une nouvelle action ; n’acceptez pas silencieusement une révision plus récente.

<a id="reference"></a>
## Référence publiée et limites

[Package npm](https://www.npmjs.com/package/@mantajs/sales-proposals/v/1.0.0) · [Identité publiée](https://mantajs.com/releases/sales-proposals/1.0.0/r2/distribution.json) · [API détaillée](https://mantajs.com/releases/sales-proposals/1.0.0/r2/docs/api.md) · [Exploitation](https://mantajs.com/releases/sales-proposals/1.0.0/r2/docs/operations.md) · [Extensions](https://mantajs.com/releases/sales-proposals/1.0.0/r2/docs/extensions.md).

L’identité publiée relie la référence à une version npm précise et aux empreintes de son archive. Suivez l’API détaillée et la recette correspondant aux versions installées. Les autres versions Medusa, Medusa Cloud et Enterprise demandent une qualification distincte. La campagne locale utilisait des prestataires de test ; elle ne qualifie ni les prestataires de paiement réels (PSP), ni les serveurs d’e-mail (SMTP), ni des garanties de charge.
