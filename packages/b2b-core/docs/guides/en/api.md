# API reference

Find the exact routes, authentication requirements and request and response contracts.

@mantajs/core 1.0.2 · Medusa 2.23.1

## Store API

GET /store/b2b/me/companies lists the signed-in customer’s company memberships. Use /store/b2b/companies/:company_id to work with that company’s catalog, shared addresses, carts and orders. Company endpoints check the customer’s permissions for the specified company.

```bash
curl --fail-with-body "$MEDUSA_BACKEND_URL/store/b2b/me/companies" \
  -H "Authorization: Bearer $MEDUSA_CUSTOMER_TOKEN" \
  -H "x-publishable-api-key: $MEDUSA_PUBLISHABLE_KEY"
```

## Admin API

GET /admin/b2b/companies lists companies. The company groups, buyers, orders, drafts, price lists and promotions each have dedicated B2B routes. Authenticate as a Medusa Admin user and use the required merchant permissions. Check the per-route HTTP contract for fields, filters, pagination, errors and the response envelope.

## Native Medusa behavior

The Core filters segmented Admin collections on the server before pagination. Use the B2B Admin paths for company orders and offers. Consult the native contracts for delegated handlers and the route inventory for the implemented surface.

## References

- [api](../../api.md)
- [native-api](../../native-api.md)
- [routes](../../routes.md)
- [segmentation](../../segmentation.md)
- [security](../../security.md)
