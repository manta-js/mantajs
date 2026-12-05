# Weight Shipping: scope and responsibilities

> Historical edition: `@b2b/weight-shipping@0.2.0` for Medusa **2.23.0**. Executed component, archive-consumer, HTTP/SQL and browser scenarios and remaining qualification limits are recorded in the compatibility matrix. See [compatibility](compatibility.md) and [installation](installation.md). Historical 2.22.x evidence below remains tied to its original candidate.


Calculate local country × physical-weight shipping prices from immutable tariff revisions. This independent plugin supplies a calculated Fulfillment provider and merchant tariff editor. No carrier service, label purchase, volumetric calculation or exchange-rate conversion is included.

Each card has a named active revision and can be archived. Publishing never rewrites earlier tariffs. Amounts use Medusa major currency units, weights grams. Physical weight is quantity × variant weight, falling back to product weight; current catalog weights are fetched server-side. Shipping profiles partition native projected items. The provider does not infer cartons, allocation or return shipping. Manual fulfillments have no carrier labels.

See [use cases](use-cases.md) for supported/extension boundaries and [compatibility](compatibility.md) before adoption.
