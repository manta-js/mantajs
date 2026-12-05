# Reproducible synthetic integration recipes

Use a disposable Customer, priced cart, supported Region and enabled bank provider. Set `BASE_URL`, `CUSTOMER_TOKEN`, `PUBLISHABLE_KEY`, `CART_ID`, `ORDER_ID`, `ADMIN_TOKEN` from that application. Create a session, complete the cart using the native completion URL, then read its order. If proof is required, upload valid synthetic PDF/PNG/JPEG bytes before completion. Confirm it is an unpaid native order; merchant approval still must not create capture. Record only an actual synthetic external receipt in this isolated test.

```sh
curl -fsS "$BASE_URL/store/bank-transfers/carts/$CART_ID/payment-session" -X POST -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "x-publishable-api-key: $PUBLISHABLE_KEY" -H 'Content-Type: application/json' -d '{}'
curl -fsS "$BASE_URL/store/carts/$CART_ID/complete" -X POST -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "x-publishable-api-key: $PUBLISHABLE_KEY" -H 'Content-Type: application/json' -d '{}'
curl -fsS "$BASE_URL/admin/bank-transfers/orders/$ORDER_ID/receipts" -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"amount":10,"reference":"SYNTHETIC-RECEIPT","idempotency_key":"example-receipt-1"}'
```

Set the example amount to the native order balance in major units. Repeat same receipt key and verify no duplicate capture. Try another Customer token and a company-bound order: both must be refused by personal endpoints. Changing cart amount/destination must invalidate prior proof. Remove disposable fixtures through native lifecycle/database teardown, retaining audit evidence as required.

Do not use real customer data or treat a synthetic receipt as real settlement. Keep fixtures in an application-owned disposable environment. These instructions do not require the source monorepo.

## Bank transfer setup

![Bank transfer setup in the integrated Medusa Admin](images/admin.png)

The merchant saved synthetic transfer instructions through the real Admin UI, reloaded them and restored the original settings. This page configures offline instructions; it does not connect to a bank or prove receipt of funds. Captured on Medusa 2.23.0 with synthetic data.
