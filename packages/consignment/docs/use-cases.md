# Reproducible synthetic integration recipes

Use isolated synthetic company/location/variant fixtures from installation prerequisites. Set `BASE_URL`, `ADMIN_TOKEN`, `COMPANY_ID`, `STORE_ID`, `VARIANT_ID`; generate a stable UUID `OPERATION_KEY` per logical create. Attach store, then create deposit and execute submit→approve→prepare→ship→receive with returned request ID. Stock changes only at native movement steps; repeated same actions/keys must not duplicate effects.

```sh
curl -fsS "$BASE_URL/admin/consignment/stores" -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' --data-binary @- <<JSON
{"company_id":"$COMPANY_ID","stock_location_id":"$STORE_ID"}
JSON
curl -fsS "$BASE_URL/admin/consignment/requests" -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' --data-binary @- <<JSON
{"stock_location_id":"$STORE_ID","operation_key":"$OPERATION_KEY","lines":[{"variant_id":"$VARIANT_ID","quantity":2}]}
JSON
```

After receipt, report one sold unit with real UTC day range and validate: one pending native Order and delivered Fulfillment, no payment/capture; Inventory debited once. Return unsold units through prepare→ship→receive; do not create an Order Return/refund. Count remaining stock: Expected is stocked quantity, Counted 0 is valid only if reservations permit. Nonzero variance enters To reconcile; Explain requires actual human reason and makes no second adjustment. Another user, changed payload under original key, changed inventory since snapshot, unknown fields and overlapping sales period must fail appropriately.

Supported: merchant deposits/sales/unsold returns/current counts on one-item variants. Not implemented: buyer portal, partial logistics, damaged goods, duplicate/transit stock, bundles, live payment or company-price/schedule/invoice composition on reported sales. Core order attribution, company pricing and commercial schedules are not established merely by native catalog sales creation. Teardown disposable DB/resources after preserving audit/native correlation; no public delete/reset operation is provided.

Do not use real customer data or treat a synthetic receipt as real settlement. Keep fixtures in an application-owned disposable environment. These instructions do not require the source monorepo.

## Consignment stores

![Consignment stores in the integrated Medusa Admin](images/admin.png)

This real Consignment list shows one synthetic stock location attached to Company B. The location and attachment were API fixture preconditions; the browser verified their visibility. No sale, shipment or stock movement is represented by this screenshot. Captured on Medusa 2.23.0 with synthetic data.
