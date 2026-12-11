# Route inventory

[API](api.md) is authoritative for payloads and authorization.

- Admin GET/POST `/admin/b2b/purchase-rules`: legacy scoped amounts/history.
- Admin GET/POST `/admin/b2b/purchase-rule-lists`: latest lists, history, audited writes.
- Store GET `/store/b2b/companies/:company_id/purchase-rules`: effective product quantity.
- Store GET `/store/b2b/companies/:company_id/carts/:cart_id/purchase-rules`: effective amount and quantities.
- Generic privileged workflow execution remains guarded by plugin middleware.
