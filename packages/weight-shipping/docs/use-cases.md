# Reproducible synthetic integration recipes

Use one disposable physical variant weighted 1000 grams and one eligible native location/profile/service zone/Region in EUR. Set `BASE_URL`, `ADMIN_TOKEN`, `VARIANT_ID`; read created card/version IDs into `CARD_ID` and `VERSION_ID`.

```sh
curl -fsS "$BASE_URL/admin/weight-shipping/rate-cards" -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"name":"Synthetic France","currency_code":"eur","is_tax_inclusive":false,"zones":[{"name":"France","countries":["fr"],"bands":[{"min_weight":0,"max_weight":3000,"amount":8.5}]}]}'
curl -fsS "$BASE_URL/admin/weight-shipping/rate-cards/$CARD_ID/publish" -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' --data-binary @- <<JSON
{"version_id":"$VERSION_ID"}
JSON
curl -fsS "$BASE_URL/admin/weight-shipping/calculate" -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' --data-binary @- <<JSON
{"rate_card_id":"$CARD_ID","country_code":"fr","currency_code":"eur","items":[{"variant_id":"$VARIANT_ID","quantity":2}]}
JSON
```

Expected weight 2000, amount 8.5. Configure native Calculated option using that published card, explicitly select it on cart/draft and verify native shipping taxes. Quantity 4 exceeds coverage and must fail; a second card zone with duplicate `fr` must fail. Publishing a different currency/tax basis on the same card must fail. Archive for teardown, remove disposable native options/fixtures after verifying no live reference. Multi-profile groups need their own eligible methods; a whole multi-profile order is not a substitute for native profile projection. Carton/volumetric/carrier/return shipment calculation requires another integration.

Do not use real customer data or treat a synthetic receipt as real settlement. Keep fixtures in an application-owned disposable environment. These instructions do not require the source monorepo.

## Weight shipping setup

![Weight shipping setup in the integrated Medusa Admin](images/admin.png)

The merchant created and published this synthetic France tariff through the real Admin UI, then reloaded it. This view shows the configured card and the native location/service-zone setup instructions. Native provider checkout has its separate integration proof; this picture alone does not prove an Order. Captured on Medusa 2.23.0 with synthetic data.

![Published tariff version in the real Admin](images/published-version.png)

The lower section of the same tariff shows version 1 Active after browser reload, with its weight range and EUR 12 rate. No native shipping option or checkout is claimed from the configuration screenshot alone.
