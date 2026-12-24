# Compatibilité

[Guide français](index.md) · [English](../en/compatibility.md)

Vérifiez les versions et les services de votre projet.

## Versions

Migration de l’API Store — Listez les entreprises du client avec `GET /store/b2b/me/companies`. Pour les opérations en entreprise, retirez le segment entreprise des chemins Store et envoyez son identifiant dans `X-Manta-Company-Id`. Incluez cet identifiant dans les clés de cache et rechargez les données au changement d’entreprise. Les URL des ressources Admin restent inchangées.

Manta 1.1.0-beta.8 associe `@mantajs/core` et `@mantajs/dashboard` en version 1.1.0-beta.8 à Medusa 2.25.2. Utilisez Node.js 24.x avec npm.

```bash
npm ls @mantajs/core @mantajs/dashboard @medusajs/medusa
```

## Réinstaller un projet à partir de la bêta 2

Depuis la bêta 2, le CLI écrit un fichier `package-lock.json` à la racine du projet selon les options choisies. En mode registre, il référence les paquets publics npm et leurs empreintes d’intégrité. Conservez-le dans Git avec `package.json`. Pour réinstaller les dépendances, lancez `npm ci` à la racine de l’application avec Node.js 24 et npm 11.21.3. Cette commande remplace `node_modules` et conserve le fichier de verrouillage.

<a id="beta-1"></a>
## Appliquer le correctif à un projet bêta 1 existant

Conservez le projet et sa base de données. Sur une branche distincte, ouvrez le fichier `package.json` à la racine de l’application. Intégrez cet extrait en conservant les autres entrées de `overrides`. Il fixe la version de `semver` utilisée par `@rushstack/node-core-library`.

```json
{
  "overrides": {
    "@rushstack/node-core-library": {
      "ajv": "8.20.0",
      "semver": "7.8.6"
    }
  }
}
```

Si votre projet possède un verrou npm de version 3, retirez uniquement l’entrée obsolète de semver 7.5.4 de RushStack avant de le recalculer. npm 11 peut conserver cette copie malgré la règle ajoutée.

```sh
node -e "const fs=require('node:fs'),f='package-lock.json',l=JSON.parse(fs.readFileSync(f)),k='node_modules/@rushstack/node-core-library/node_modules/semver';if(l.packages[k]?.version==='7.5.4'){delete l.packages[k];fs.writeFileSync(f,JSON.stringify(l,null,2)+'\n')}"
npm install --package-lock-only
```

Examinez les changements de `package-lock.json` et vérifiez que Core et Dashboard restent en version 1.1.0-beta.1. Si le projet ne possède aucun fichier de verrouillage, npm résout toutes les dépendances. Vérifiez le résultat avant de poursuivre.

```sh
npm ci
npm explain semver@7.8.6
npm run build
```

Vérifiez que `npm explain` cite `@rushstack/node-core-library` pour la version 7.8.6. Testez une commande entreprise et enregistrez les deux fichiers dans Git. Ce correctif seul ne nécessite aucune migration de la base de données.

## Avant de commencer

Installez Node.js 24, npm et Git. Choisissez Docker pour lancer PostgreSQL et Redis en local, ou préparez une base PostgreSQL et une instance Redis dédiées. Avec PostgreSQL local ou externe, définissez `REDIS_URL` dans le terminal en gardant sa valeur privée. Le panier utilise Redis pour coordonner les modifications. Vous pouvez donc réussir à ouvrir le catalogue sans pouvoir modifier le panier.

<a id="shipping-profile"></a>
## L’installation échoue avec un alias shipping_profile introuvable

Si la migration affiche `Service with alias "shipping_profile" was not found`, vérifiez le chemin absolu du dossier `node_modules` du projet. Medusa 2.25.2 peut s’arrêter à la première occurrence de `dist` en minuscules et chercher ses modèles dans le mauvais dossier.

Pour une nouvelle installation, changez d’emplacement ou de nom de projet pour que le chemin complet ne contienne plus `dist`. Par exemple, remplacez `distribution/my-district` par `projects/shop` et vérifiez aussi les dossiers parents. Conservez le projet et la base existants. Laissez en place les dossiers `dist` des dépendances.

## Avant une mise à jour

Conservez le fichier de verrouillage, sauvegardez PostgreSQL et répétez la mise à jour sur une copie isolée. Vérifiez les accès Admin existants et les invitations en attente. Révoquez les liens qui ne doivent plus donner accès. Contrôlez les tarifs entreprise, l’historique et une commande de test avant de basculer le trafic.
