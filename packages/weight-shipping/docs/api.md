# HTTP API, middleware and business effects

All routes are native merchant `/admin` endpoints and rely on the host's Admin authentication. There are no Store routes or custom native-route middleware. Bodies are strict Zod objects; extra fields, negative/nonfinite amounts, nonpositive quantities, gaps/overlaps, unavailable destinations/currencies/weights and invalid pins fail with Medusa invalid-data errors. Unknown IDs follow native retrieval errors. No route accepts client-provided weights or negotiated prices.

| Route suffix (`/admin/weight-shipping`) | Input | Response and effect |
| --- | --- | --- |
| GET /rate-cards | No pagination/filter/tri input | `{rate_cards,count}`, newest 100 cards |
| POST /rate-cards | `{name,...tariff}`; trimmed name 1–200 | 201 `{rate_card,version}`, initial draft; compensates card if version fails |
| GET /rate-cards/:id | ID | `{rate_card,versions}`, newest 100 revisions |
| POST /rate-cards/:id | `{name?,archived?}` | `{rate_card}`, mutable label/archive only |
| DELETE /rate-cards/:id | ID | 204; archives, never deletes history |
| POST /rate-cards/:id/versions | Complete tariff | 201 `{version}`, always creates a new revision |
| POST /rate-cards/:id/publish | `{version_id}` | `{rate_card}`, publishes matching revision and changes active pointer under publication lock |
| POST /calculate | `{rate_card_id,version_id?,country_code,currency_code,items:[{variant_id,quantity}]}` | `{quote}` from live catalog weights; quantity positive integer |

Tariff: `{currency_code,is_tax_inclusive,zones:[{name,countries:[code],bands:[{min_weight,max_weight,amount}]}]}`. Tariff codes must be lowercase regex `[a-z]{3}` / `[a-z]{2}`; the HTTP schema rejects uppercase configuration (calculation accepts either case). Countries are unique across all zones. Bands cover continuously from zero, exclusive lower/inclusive upper, nonnegative amounts, finite positive max. No automatic maximum-band fallback. Publication locks currency/tax basis for the card forever; use a new card for another basis.

Quote fields: `amount,currency_code,is_tax_inclusive,weight_grams,country_code,zone,band,rate_card_id,version_id`. The native provider returns only `calculated_amount` and `is_calculated_price_tax_inclusive`. Versions and creates have no idempotency-key contract: reread after a lost response to avoid duplicate revisions. A published pin remains usable after archive; unpinned archived calculation refuses. Native tax module owns taxes.

## Exhaustive exported HTTP methods

The following inventory is generated from every `src/api/**/route.ts`. Paths use `:name` for dynamic segments. A file without a GET export does not create a collection GET. Handler names are implementation identifiers, not additional public endpoints.

| Method | Path | Handler |
| --- | --- | --- |
| POST | `/admin/weight-shipping/calculate` | `calculate` |
| POST | `/admin/weight-shipping/rate-cards/:id/publish` | `publish` |
| GET | `/admin/weight-shipping/rate-cards/:id` | `card` |
| POST | `/admin/weight-shipping/rate-cards/:id` | `card` |
| DELETE | `/admin/weight-shipping/rate-cards/:id` | `card` |
| POST | `/admin/weight-shipping/rate-cards/:id/versions` | `versions` |
| GET | `/admin/weight-shipping/rate-cards` | `cards` |
| POST | `/admin/weight-shipping/rate-cards` | `cards` |

Inventory total: **8 method/path pairs**. No additional method is promised.

See [use cases](use-cases.md) for complete authorized and refusal recipes, [security](security.md) for trust boundaries, and [extensions](extensions.md) for direct server calls.

## Explicit refusal examples

Set `BASE_URL` to the disposable consumer URL and `ADMIN_TOKEN` to a real merchant token from that consumer. A request with no merchant credentials must fail authentication (401). An authenticated strict write with an unknown field must fail input validation (normally400), without changing data. Inspect status with `-i`; do not use `-f` when inspecting expected errors.

```sh
curl -i "$BASE_URL/admin/weight-shipping/rate-cards"
curl -i "$BASE_URL/admin/weight-shipping/rate-cards" -X POST -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' -d '{"unexpected_field":true}'
```

These examples cover authentication/body refusal. Resource ownership, revoked membership, wrong-state and retry conflict cases in [use cases](use-cases.md) must be exercised with that application's synthetic fixture IDs; a syntax check alone cannot prove those refusals.
