# API reference

Find the exact routes, authentication requirements and request and response contracts.

Core 1.1.0-beta.4 · Medusa 2.23.1. Start with [the functional documentation](../../index.md); historical 1.0.5 archive receipts remain separate.

## Store API

GET /store/b2b/me/companies lists the signed-in customer’s company memberships. Use /store/b2b/companies/:company_id to work with that company’s catalog, shared addresses, carts and orders. Company endpoints check the customer’s permissions for the specified company.

```bash
curl --fail-with-body "$MEDUSA_BACKEND_URL/store/b2b/me/companies" \
  -H "Authorization: Bearer $MEDUSA_CUSTOMER_TOKEN" \
  -H "x-publishable-api-key: $MEDUSA_PUBLISHABLE_KEY"
```

Company applications use [review by default](../../admission.md): submitting a request does not create active membership. Approval activates the authenticated applicant as a Buyer. Invitations for additional people retain their explicit authenticated acceptance flow. See [company access](company-roles.md) for the membership defaults.

### Company details

Read the selected company with `GET /store/b2b/companies/:company_id` and its single billing address with `GET /store/b2b/companies/:company_id/addresses?kind=billing`. An empty address list means billing has yet to be provided. Both roles can read these details.

An active Admin with `company.manage` can send a partial update to `POST /store/b2b/companies/:company_id`. For example, to rename a company and create its first billing address, send

```json
{
  "name": "Atlas Studio",
  "billing_address": {
    "company": "Atlas Studio",
    "address_1": "12 rue Neuve",
    "city": "Tours",
    "postal_code": "37000",
    "country_code": "fr"
  }
}
```

Supply at least one change. The first billing address requires the street, city, postal code and a lowercase two-letter country code. You can also supply `first_name`, `last_name`, `company`, `address_2`, `province` and `phone`. Send `null` to clear any of the last three fields. Text fields are trimmed and limited to 200 characters. Omitted values remain unchanged. When the billing name exactly matches the former company name, it follows a rename unless you supply an explicit billing name. A custom billing name is preserved.

The response contains `company` with `id`, `name`, `currency_code` and `status`, and `billing_address` (or `null` if absent). The server saves both in one transaction. Invalid input returns HTTP 400. A Member receives HTTP 403 for edits, including billing edits through the shared address routes. Use the separate shipping address controls for delivery. Changes leave previous orders, registration details, currency and the company slug intact.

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
