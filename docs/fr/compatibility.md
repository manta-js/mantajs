# Compatibilité

[Guide français](index.md) · [English](../en/compatibility.md)

Vérifiez les versions et les services de votre projet.

## Versions

Manta 1.1.0-beta.1 associe `@mantajs/core` et `@mantajs/dashboard` en version 1.1.0-beta.1 à Medusa 2.23.1. Utilisez Node.js 24.x avec npm.

```bash
npm ls @mantajs/core @mantajs/dashboard @medusajs/medusa
```

## Avant de commencer

Installez Node.js 24, npm et Git. Choisissez Docker pour lancer PostgreSQL et Redis en local, ou préparez une base PostgreSQL et une instance Redis dédiées. Avec PostgreSQL local ou externe, définissez `REDIS_URL` dans le terminal en gardant sa valeur privée. Le panier utilise Redis pour coordonner les modifications. Vous pouvez donc réussir à ouvrir le catalogue sans pouvoir modifier le panier.

<a id="shipping-profile"></a>
## L’installation échoue avec un alias shipping_profile introuvable

Si la migration affiche `Service with alias "shipping_profile" was not found`, vérifiez le chemin absolu du dossier `node_modules` du projet. Medusa 2.23.1 peut s’arrêter à la première occurrence de `dist` en minuscules et chercher ses modèles dans le mauvais dossier.

Pour une nouvelle installation, changez d’emplacement ou de nom de projet pour que le chemin complet ne contienne plus `dist`. Par exemple, remplacez `distribution/my-district` par `projects/shop` et vérifiez aussi les dossiers parents. Conservez le projet et la base existants. Laissez en place les dossiers `dist` des dépendances.

## Avant une mise à jour

Conservez le fichier de verrouillage, sauvegardez PostgreSQL et répétez la mise à jour sur une copie isolée. Vérifiez les accès Admin existants et les invitations en attente. Révoquez les liens qui ne doivent plus donner accès. Contrôlez les tarifs entreprise, l’historique et une commande de test avant de basculer le trafic.
