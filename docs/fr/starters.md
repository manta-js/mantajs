# Les boutiques Manta et Forge

[Guide français](index.md) · [English](../en/starters.md)

Choisissez une boutique prête à l’emploi et connectez-la à votre backend Manta.

## Deux designs, une suite

Choisissez Manta pour une boutique fashion ou Forge pour une boutique industrielle. Les deux utilisent les mêmes capacités backend Manta. Vous pouvez aussi créer le backend et l’Admin marchand sans boutique.

```bash
npx create-manta-app
```

La commande utilise la version par défaut du registre npm. Pour tester la candidate bêta 2 avec ses archives locales, consultez le [guide du CLI](../../packages/create-manta-app/README.md).

Choisissez la boutique dans l’assistant interactif. Consultez les [questions d’installation](start.md#questions).

## Choisir les acheteurs accueillis

La suite prend en charge les applications B2B privées et mixtes B2B/B2C. Les achats professionnels utilisent un contexte entreprise actif ; les achats personnels gardent leur panier. Un starter autonome peut aussi fonctionner avec Medusa natif pour le commerce particulier. Déclarez le même mode dans `commerce.mode` côté backend et dans la clé `manta` de `next.config.ts` côté boutique : `mixed` ou `b2b_only`. Ni la base de données ni l’environnement ne le définissent.

<a id="connection"></a>
## Configurer la connexion commune

L’assistant connecte automatiquement la boutique. Pour un clone séparé, copiez si nécessaire `.env.example` dans `.env.local`. Remplacez les valeurs d’exemple par les identifiants de votre backend.

.env.local dans la boutique clonée

```dotenv
MEDUSA_BACKEND_URL=http://localhost:9000
NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=pk_your_medusa_publishable_key
MEDUSA_REGION_ID=reg_your_region
MEDUSA_SALES_CHANNEL_ID=sc_your_sales_channel
MANTA_COOKIE_SECRET=replace-with-a-locally-generated-secret
MANTA_COOKIE_SECURE=false
```

Générer le secret de cookie localement

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Copiez la valeur aléatoire générée dans `MANTA_COOKIE_SECRET` ; elle doit contenir au moins 32 caractères. Ce secret serveur signe les sessions de boutique et reste nécessaire en mode particulier seul. Ne le placez pas dans une variable `NEXT_PUBLIC_`. Utilisez une clé Store publiable pour `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY`, jamais une clé Admin. Gardez `.env.local` hors de Git et des journaux publics.

Dans `next.config.ts`, conservez la clé `manta` dans les options transmises à `withManta`. Utilisez par exemple `manta: { commerce: { mode: "mixed" }, plugins: [] }`. Alignez le mode sur le backend (`mixed` ou `b2b_only`) et recompilez. Sans cette clé, le starter fonctionne en vente aux particuliers avec Medusa.

Redémarrez après modification des variables d’environnement. Utilisez la même origine pour la boutique, les autorisations CORS de la boutique et de l’authentification, et la page d’acceptation des invitations.

## Connecter de vrais produits, prix et stocks

Le backend porte les produits, variantes, prix, canaux de vente, stocks et livraisons. Le starter affiche le prix contextuel calculé renvoyé par ce backend. Il n’invente pas un prix nul lorsqu’une variante n’a pas de prix calculé utilisable. Les [listes de prix et promotions entreprise](catalogue-pricing.md) restent une configuration backend.

- Vérifiez la publication du produit et son affectation au canal sélectionné. La clé publiable doit autoriser ce même canal.
- Vérifiez la région, sa devise et le prix de chaque variante à vendre. Sélectionnez une entreprise avant de vérifier son tarif professionnel.
- Pour les variantes avec gestion de stock, vérifiez les quantités disponibles, les lieux de stock desservant le canal et la politique backend de commande hors stock. Un produit visible ne prouve pas que la quantité demandée peut être commandée.
- Configurez une option de livraison applicable à la destination et aux produits. Vérifiez la livraison et les totaux du panier avant confirmation.

Passer de Manta à Forge change la présentation, pas vos données. Une boutique Forge clonée et connectée au seed textile Manta affiche les produits textiles de ce backend. Préparez un catalogue industriel dans le backend si c’est l’expérience souhaitée. Aucun des starters autonomes ne contient de seed backend ou d’export de base.

<a id="errors"></a>
## Diagnostiquer la connexion avant de recommander

| Symptôme | Contrôle et reprise |
| --- | --- |
| Configuration absente ou secret de cookie invalide | Vérifier `.env.local`, les identifiants Medusa requis et un secret d’au moins 32 caractères. Redémarrer la boutique. |
| Backend inaccessible | Vérifier le processus backend et `MEDUSA_BACKEND_URL` depuis le serveur de la boutique, et pas uniquement depuis le navigateur. |
| Catalogue vide ou prix indisponible | Vérifier publication, association clé/canal, région, devise et prix contextuels des variantes. Ne pas remplacer des données backend absentes par des valeurs de démonstration frontend. |
| Espace entreprise refusé | Vérifier le mode frontend, l’intégration backend Manta, le client connecté, la Company active et le rattachement Buyer actif. Reprendre l’admission ou l’acceptation d’invitation. |
| Aucune option de livraison disponible | Vérifier destination, profil de livraison, zone desservie et configuration canal/lieu dans le backend. |
| Panier modifié ou réponse de commande perdue | Actualiser d’abord livraison/totaux et commandes récentes. Une réponse interrompue ne prouve pas l’échec de la commande. Ne pas créer immédiatement une commande en double. |

<a id="production"></a>
## Préparer la boutique pour le déploiement

Utilisez Node.js 24.x pour la compilation et l’exécution. Dans chaque dépôt autonome, les contrôles et commandes de production fournis sont :

```bash
npm test
npm run typecheck
npm run lint
npm run build
PORT=8000 npm start
```

Sous HTTPS, définissez `MANTA_COOKIE_SECURE=true` et configurez `MANTA_PUBLIC_ORIGIN` avec l’origine HTTPS publique réelle de la boutique sur le serveur. Configurez les origines autorisées et l’envoi d’e-mails du backend pour la récupération de mot de passe et les invitations. Les secrets et accès à la base restent côté serveur.

Le paiement de démonstration utilise `pp_system_default` pour les tests. Configurez et vérifiez votre intégration de paiement avant tout encaissement réel.
