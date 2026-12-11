# Public integration

`@mantajs/purchase-rules/extensions` exports `purchaseRulesExtension()`, `validateCartQuantities(container, companyId, items)`, `evaluateQuantities`, `effectiveQuantity`, and pure `resolveRule`.

The extension ID is `purchase-rules.minimum`. Bootstrap registers it automatically. All policy reads are read-only; Core owns actor authorization and cart serialization. B2C returns without loading rules. Core operation `cart.items.update` passes a server-calculated complete resulting `items` array; `proposed_items` records the raw mutation requests of `{variant_id,quantity}` before mutation under its cart lock. Native checkout and Core purchase paths call quantity validation. Cart completion additionally reloads native totals and evaluates amount minimum. Backend order/draft creation validates quantity but has no new amount check. The plugin cannot grant a purchase denied by Core or other extensions.

`@mantajs/purchase-rules/workflows` retains `setPurchaseMinimumWorkflow` and `evaluatePurchaseMinimumWorkflow`. These are privileged backend facades; authenticate/authorize actual merchant identity before passing `actor_id`/`actor_type`. An ID is not a credential. Generic HTTP workflow execution is blocked for these operations; use dedicated Admin routes. Writes recheck merchant existence/API key validity even for replay. New list writes use the dedicated authenticated Admin route.

No new events are emitted. No checkout lock is taken inside validators. Validators never mutate carts, prices, payment state or policy data. Group targeting uses Core Company groups, never native Customer groups. Amount comparisons use decimal arithmetic and raw native totals; unsafe numeric inputs are refused.
