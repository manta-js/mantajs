# Listes de prix et promotions

Définissez des conditions commerciales par entreprise ou groupe d’entreprises.

@mantajs/core 1.0.0 · Medusa 2.23.1

## Choisir les entreprises concernées

Dans les listes de prix ou promotions B2B, cliquez sur Create. Avec Companies vous ciblez des comptes précis. Avec Company groups vous ciblez un groupe. Terminez les étapes Medusa et enregistrez. Le Core conserve la sélection dans les règles du tarif ou de la promotion.

![Ciblage Company et Company Group dans le formulaire natif de liste de prix](../../images/prices.png)

## Appliquer le même ciblage par l’API

Ajoutez le champ facultatif suivant au corps de création natif sur POST /admin/b2b/price-lists ou POST /admin/b2b/promotions. Cet extrait complète les champs habituels de l’offre. Chaque sélecteur accepte jusqu’à 100 identifiants existants. Faites un GET sur la sous-route /audience de l’offre pour vérifier le résultat.

```json
{
  "additional_data": {
    "b2b_audience": {
      "company_ids": [
        "bcomp_example"
      ],
      "company_group_ids": [
        "bgroup_example"
      ]
    }
  }
}
```

![Create Promotion avec des entreprises et groupes sélectionnés](../../images/promotions.png)

## Cibler une promotion

Dans Promotions B2B, choisissez le type de promotion natif, puis Companies et Company groups dans Details. Terminez les étapes natives restantes. La capture montre la sélection du ciblage avant l’enregistrement de la promotion.

![Ciblage Company et Company Group dans les détails natifs de promotion](../../images/promotions.png)

## Références

- [api](../../api.md)
- [segmentation](../../segmentation.md)


Les captures de cette page proviennent de l’édition Medusa2.23.0 sur données synthétiques ; elles illustrent le parcours et ne prouvent pas l’archive courante.
