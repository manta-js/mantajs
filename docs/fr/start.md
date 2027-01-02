# Créer votre application Manta

[Guide français](index.md) · [English](../en/start.md)

Lancez une commande, puis laissez l’assistant interactif préparer votre application.

[Sales Proposal](https://mantajs.com/fr/docs/plugins/sales-proposals/) réunit propositions, devis et assistance. [Approvals](https://mantajs.com/fr/docs/plugins/approvals/) permet aux administrateurs de définir les règles d’achat. Les deux plugins et Stripe en mode test sont présélectionnés. Utilisez `--composition core --no-stripe` pour garder uniquement Core et Dashboard.

## Avant de commencer

Installez Node.js 24, npm et Git. Choisissez Docker pour lancer PostgreSQL et Redis en local, ou préparez une base PostgreSQL et une instance Redis dédiées. Avec PostgreSQL local ou externe, définissez `REDIS_URL` dans le terminal en gardant sa valeur privée. Le panier utilise Redis pour coordonner les modifications. Vous pouvez donc réussir à ouvrir le catalogue sans pouvoir modifier le panier.

Avec Medusa 2.25.9, évitez la suite de lettres minuscules `dist` dans le nom du projet et de ses dossiers parents. Par exemple, `distribution` et `my-district` peuvent faire échouer l’installation. [Résoudre l’erreur shipping_profile](compatibility.md#shipping-profile)

## Lancer l’assistant

```bash
npx create-manta-app
```

Pour installer précisément cette version, lancez `npx create-manta-app@1.1.0-beta.9.1`. Voir les [options du CLI](../../packages/create-manta-app/README.md).

L’assistant demande le nom du projet, le mode de commerce et la boutique, puis le compte marchand et la base. Utilisez ↑/↓ et Entrée dans les menus.

| Choix | Options |
| --- | --- |
| Commerce | B2B seul, ou B2B + B2C. |
| Boutique | Aucune boutique ; Manta, le thème fashion ; ou Forge, le thème industriel. |

<a id="questions"></a>
## Les questions, dans l’ordre

1. Saisissez un nouveau nom de projet, par exemple `my-manta`. Choisissez **B2B + B2C** pour comparer achats personnels et professionnels, ou **B2B seul** pour les achats en entreprise.
2. Sélectionnez **Manta** ou **Forge** avec les flèches et validez avec Entrée. Sans boutique, vous pouvez explorer le Dashboard. L’exercice suivant nécessite une boutique connectée.
3. Indiquez votre adresse e-mail de marchand et choisissez la base de données prévue. L’assistant installe Core et Dashboard dans l’application Medusa.

## Laisser Manta préparer l’application

L’assistant normal crée le projet, installe les dépendances, prépare la base choisie et lance l’application. Suivez l’accès marchand et les adresses affichés dans votre terminal. L’accès est aussi enregistré en privé dans `apps/backend/.starter/admin-access.json` : acceptez l’invitation native pour choisir le mot de passe d’un nouveau compte, ou connectez-vous normalement si ce compte marchand existe déjà. La boutique est normalement sur http://localhost:8000 et l’Admin sur http://localhost:9000/app.

Le README généré décrit votre propre projet. Pour redémarrer l’application plus tard, lancez la commande suivante depuis son dossier.

```bash
npm run dev
```

<a id="first-order"></a>
## Passer votre première commande en entreprise

1. Ouvrez en privé `apps/backend/.starter/demo-credentials.json`. Choisissez un acheteur de démonstration disposant d’identifiants et d’un accès actif à une entreprise. Utilisez un profil de navigateur distinct pour la boutique.
2. Connectez-vous sur `http://localhost:8000`, sélectionnez l’entreprise et vérifiez son nom. Choisissez une variante en stock et ajoutez-la au panier.
3. Vérifiez les adresses, saisissez l’e-mail de contact et le téléphone de livraison, puis sélectionnez la livraison. Vérifiez le total et utilisez le paiement de test du système. Aucune carte ne sera débitée.
4. Validez une seule fois. Comparez le numéro, l’entreprise et le montant de la commande dans l’historique de l’entreprise et dans le Dashboard du marchand.

[Refaire cet achat avec un collègue](recipes.md)

<a id="agents"></a>
## Connecter les documentations Manta et Medusa

Depuis le projet généré, choisissez Codex, Claude Code ou Cursor. Le configurateur sélectionne les MCP documentaires Manta et Medusa et conserve les connexions existantes. Remplacez `codex` par `claude` ou `cursor` selon votre client.

```bash
npm run docs:connect -- --client codex
```

Ouvrez le projet dans votre client. Vérifiez les paramètres de confiance et les deux connexions, puis demandez une source à chaque serveur documentaire.

## Vous utilisez déjà Medusa ?

L’assistant crée une nouvelle application. Conservez votre projet existant et comparez sa configuration à celle du backend généré dans un dossier distinct.
