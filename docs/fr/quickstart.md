# Passer sa première commande entreprise

[English](../en/quickstart.md) · [Guide d’installation](start.md)

Installez Node.js 24, npm et Git. Pour un essai local, Docker Engine et Compose peuvent démarrer PostgreSQL et Redis. Si vous fournissez votre propre base PostgreSQL, réservez-la à ce projet et définissez `REDIS_URL` en privé avant de lancer le créateur. Le panier entreprise nécessite Redis.

Choisissez un nouveau dossier de projet. Avec Medusa 2.23.1, évitez la suite de lettres minuscules `dist` dans son chemin, y compris dans les dossiers parents.

```sh
npx create-manta-app
```

La commande utilise la version par défaut du registre npm. Pour tester la candidate bêta 2 avec ses archives locales, consultez le [guide du CLI](../../packages/create-manta-app/README.md).

1. Choisissez **B2B only** pour un portail privé ou **B2B + B2C** pour une boutique mixte. Sélectionnez **Manta** ou **Forge**, indiquez l’adresse e-mail du marchand et choisissez la base de données.
2. Ouvrez le Dashboard du marchand à l’adresse indiquée dans le terminal. Utilisez un autre profil de navigateur pour la boutique.
3. Ouvrez en privé `apps/backend/.starter/demo-credentials.json` dans le projet généré. Choisissez un acheteur de démonstration ayant accès à une entreprise. Connectez-vous, sélectionnez cette entreprise et ajoutez une variante en stock.
4. Vérifiez les adresses, l’e-mail de contact, le téléphone de livraison et le mode d’expédition. Sélectionnez le paiement de test du système et validez une seule fois. Aucune carte n’est débitée.
5. Comparez le numéro de commande, l’entreprise et le montant dans l’historique de l’entreprise et dans le Dashboard du marchand.

[Essayer le panier partagé](recipes.md) · [Dépannage](compatibility.md) · [Retour au guide](index.md)
