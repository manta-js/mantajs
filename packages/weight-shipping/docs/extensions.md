# Extensions and package entry points

Package `@b2b/weight-shipping` exports the following runtime map. Do not invent a root export or use workspace aliases; import only a subpath resolved by this map and present in the built archive. Wildcards expose implementation paths, not a blanket compatibility promise. Prefer documented workflows/provider contracts over raw model writes or HTTP-handler invocation. The `.medusa/server` layout is compiled package content, not a directory available before plugin build.

```json
{
  "./package.json": "./package.json",
  "./modules/*": "./.medusa/server/src/modules/*/index.js",
  "./.medusa/server/src/modules/*": "./.medusa/server/src/modules/*/index.js",
  "./*": "./.medusa/server/src/*.js",
  "./admin": {
    "import": "./.medusa/server/src/admin/index.mjs",
    "require": "./.medusa/server/src/admin/index.js",
    "default": "./.medusa/server/src/admin/index.js"
  },
  "./providers/*": "./.medusa/server/src/providers/*/index.js",
  "./lib/*": "./.medusa/server/src/lib/*.js",
  "./compat/*": "./compat/*"
}
```


## Preferred composition

```ts
import { quote, totalWeight, validateTariff } from "@b2b/weight-shipping/lib/rules"
import type { Band, Tariff } from "@b2b/weight-shipping/lib/rules"
```

`validateTariff(t:Tariff):Tariff`, `totalWeight(items:any[]):number`, `quote(t,country,currency,weight)` implement deterministic validation/calculation. Raw `totalWeight` expects enriched item data; do not pass client weights to a trusted shipping calculation. Provider `calculatePrice(option,data,context)` refetches weights and consumes native projected quantities. `getFulfillmentOptions()` returns published `{id,name,rate_card_id}` entries. `createFulfillment` returns empty data/labels; `createReturnFulfillment` throws. `WeightShippingService.addVersion`/`publishVersion`/`calculate` are server services; direct publication must hold the documented lock. No hooks/workflows/events are added.

## Source symbol inventory

Every named export below is reachable only through a matching compiled export subpath. HTTP handlers, schema helpers, raw services and recovery internals are listed for exhaustiveness, **not** recommended extension APIs. Migration classes, model declarations and remote-link defaults are implementation details; models/links are catalogued in [data](data.md). Type declarations follow the built archive; inferred/`any` signatures retain their source limits.

| Source subpath | Named exports |
| --- | --- |
| `lib/admin` | `cards`, `card`, `versions`, `publish`, `calculate` |
| `lib/items` | `liveItems` |
| `lib/rules` | `Band`, `Tariff`, `validateTariff`, `totalWeight`, `quote` |
| `modules/weight-shipping/index` | `WEIGHT_SHIPPING`, `default` |
| `modules/weight-shipping/service` | `WeightShippingService`, `default` |
| `providers/weight-shipping/index` | `default` |
| `providers/weight-shipping/service` | `WeightShippingProvider`, `default` |

## Input schemas and types

These source-derived declarations specify validation bounds and type names. Implementation imports are shown as declaration context; consumer imports use the package subpaths above.

### lib/rules.ts

```ts
import { MedusaError } from "@medusajs/framework/utils";
export type Band = { min_weight: number; max_weight: number; amount: number };
export type Tariff = {
  currency_code: string;
  is_tax_inclusive: boolean;
  zones: { name: string; countries: string[]; bands: Band[] }[];
};
```

## Function parameter signatures

These signatures are transcribed from the exported source functions and provider methods. Return values are described by the preferred contracts above and the API/model reference; inference-only internals have no stable return-type promise. Parameter types imported by the source refer to native Medusa types or declarations in that subpath.

### `lib/admin.ts`

```ts
cards(req: MedusaRequest, res: MedusaResponse)

card(req: MedusaRequest, res: MedusaResponse)

versions(req: MedusaRequest, res: MedusaResponse)

publish(req: MedusaRequest, res: MedusaResponse)

calculate(req: MedusaRequest, res: MedusaResponse)
```

### `lib/items.ts`

```ts
liveItems(query: any, items: any[])
```

### `lib/rules.ts`

```ts
validateTariff(t: Tariff)

totalWeight(items: any[])

quote(
  t: Tariff,
  country: string,
  currency: string,
  weight: number,
)
```

### `providers/weight-shipping/service.ts`

```ts
getFulfillmentOptions()

canCalculate()

validateOption(data: Record<string, unknown>)

validateFulfillmentData(
    _option: Record<string, unknown>,
    _data: Record<string, unknown>,
    _context: any,
  )

calculatePrice(
    option: Record<string, unknown>,
    _data: Record<string, unknown>,
    context: CalculateShippingOptionPriceContext,
  )

createFulfillment()

cancelFulfillment()

createReturnFulfillment()
```
