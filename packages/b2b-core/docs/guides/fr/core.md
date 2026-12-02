# Comprendre le Core

Comprenez comment s’articulent les entreprises, acheteurs, groupes et contextes de vente.

@mantajs/core 1.0.0 · Medusa 2.23.1

## Company, Customer, Buyer

Company est le compte acheteur. Customer est la personne. Buyer relie une personne à une entreprise et définit son accès aux ressources de cette entreprise. Company Group regroupe des entreprises pour les conditions commerciales.

![Les entreprises dans l’Admin natif Medusa](../../images/companies.png)

## Achats personnels et achats entreprise

L’achat personnel passe par les API Store de Medusa. L’achat entreprise commence sur une route Store liée à l’entreprise. Gardez ce contexte par panier et par onglet. Le serveur vérifie l’appartenance et conserve l’attribution sur la commande.

## Installer le Core

Utilisez l’archive Core fournie et les versions Medusa déclarées par le paquet. Ce candidat de diffusion cible Medusa2.23.1 ; son reçu d’archive final détermine la qualification. Déclarez @mantajs/core dans la liste de plugins existante, vérifiez les patchs requis par cette livraison, puis exécutez les migrations sur une base de test.
Après lecture des instructions de compatibilité et de patchs, installez l’archive avec npm install @mantajs/core@1.0.0. Déclarez le plugin comme ci-dessous, puis lancez npx medusa db:migrate.

```ts
plugins: [{ resolve: "@mantajs/core", options: {} }]
```

## Références

- [installation](../../installation.md)
- [data](../../data.md)
- [compatibility](../../compatibility.md)


Les captures de cette page proviennent de l’édition Medusa2.23.0 sur données synthétiques ; elles illustrent le parcours et ne prouvent pas l’archive courante.
