# Référence API

Trouvez les routes, les exigences d’authentification et les contrats de requête et de réponse.

@mantajs/core 1.0.1 · Medusa 2.23.1

## API Store

GET /store/b2b/me/companies liste les entreprises du client connecté. Utilisez /store/b2b/companies/:company_id pour son catalogue, ses adresses partagées, ses paniers et ses commandes. Le serveur vérifie les droits du client sur l’entreprise demandée.

```bash
curl --fail-with-body "$MEDUSA_BACKEND_URL/store/b2b/me/companies" \
  -H "Authorization: Bearer $MEDUSA_CUSTOMER_TOKEN" \
  -H "x-publishable-api-key: $MEDUSA_PUBLISHABLE_KEY"
```

## API Admin

GET /admin/b2b/companies liste les entreprises. Les groupes, acheteurs, commandes, brouillons, listes de prix et promotions ont leurs routes B2B. Authentifiez un utilisateur de l’Admin Medusa disposant des droits requis. Le contrat par route précise les champs, filtres, pagination, erreurs et l’enveloppe de réponse.

## Comportement natif de Medusa

Le Core filtre côté serveur les collections Admin segmentées avant pagination. Utilisez les chemins Admin B2B pour les commandes et offres entreprise. Consultez les contrats natifs pour les opérations déléguées et l’inventaire pour connaître les routes livrées.

## Références

- [api](../../api.md)
- [native-api](../../native-api.md)
- [routes](../../routes.md)
- [segmentation](../../segmentation.md)
- [security](../../security.md)
