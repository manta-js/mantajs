# Data, ownership and invariants

WeightRateCard stores name, nullable active revision ID and archived flag. WeightRateVersion stores indexed card ID, JSON tariff and nullable publication timestamp. Models do not store cart stock, tax rates or accepted-order prices. Native option/server context supplies card/version; host quote/order application owns accepted explanation snapshots. No schema-level revision uniqueness or public idempotent-create key is defined: use the service and publication lock rather than writing model rows.

Back up these facts together with referenced native resources. Plugin removal is not a financial/inventory reversal. Personal/actor/company names and audit identifiers may be personal data; the host defines lawful retention and deletion, which must preserve required financial/audit evidence. No automatic purge policy is shipped.

## entities

Declaration from `src/modules/weight-shipping/models/entities.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import { model } from "@medusajs/framework/utils";
export const WeightRateCard = model.define("weight_rate_card", {
  id: model.id({ prefix: "wrc" }).primaryKey(),
  name: model.text(),
  active_version_id: model.text().nullable(),
  archived: model.boolean().default(false),
});
export const WeightRateVersion = model.define("weight_rate_version", {
  id: model.id({ prefix: "wrv" }).primaryKey(),
  rate_card_id: model.text().index(),
  tariff: model.json(),
  published_at: model.dateTime().nullable(),
});
```
