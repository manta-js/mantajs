# Public integration

`@mantajs/purchase-rules/extensions` exports `purchaseRulesExtension()`, `validateCartQuantities(container, companyId, items)`, `evaluateQuantities`, `effectiveQuantity`, and pure `resolveRule`.

The extension ID is `purchase-rules.minimum`. Bootstrap registers it automatically. All policy reads are read-only; Core owns actor authorization and cart serialization. B2C returns without loading rules. Core operation `cart.items.update` passes a server-calculated complete resulting `items` array; `proposed_items` records the raw mutation requests of `{variant_id,quantity}` before mutation under its cart lock. Native checkout and Core purchase paths call quantity validation. Cart completion additionally reloads native totals and evaluates amount minimum. Backend order/draft creation validates quantity but has no new amount check. The plugin cannot grant a purchase denied by Core or other extensions.

`@mantajs/purchase-rules/workflows` retains `setPurchaseMinimumWorkflow` and `evaluatePurchaseMinimumWorkflow`. These are privileged backend facades; authenticate/authorize actual merchant identity before passing `actor_id`/`actor_type`. An ID is not a credential. Generic HTTP workflow execution is blocked for these operations; use dedicated Admin routes. Writes recheck merchant existence/API key validity even for replay. New list writes use the dedicated authenticated Admin route.

No new events are emitted. No checkout lock is taken inside validators. Validators never mutate carts, prices, payment state or policy data. Group targeting uses Core Company groups, never native Customer groups. Amount comparisons use decimal arithmetic and raw native totals; unsafe numeric inputs are refused.

## Accepted negotiated Draft placement

The extension implements Core's four dedicated typed Draft hooks. `validateDraftPlacement` and `prepareDraftPlacement` reload the real accepted Company Draft under the proposition lease, check current acceptance/revision/Buyer, then enforce current variant lots and order amount policies. The prepare hook returns `undefined`; complete/compensate are no-ops. Purchase Rules never creates a financial receipt and cannot by itself authorize an Employee Order. Approval remains a separate provider.

Quantities come from native raw quantities and must be positive safe integers before conversion to JavaScript integers. Identical variant lines combine; different variants never combine. Amounts use exact native raw merchandise total minus merchandise tax, after discounts and excluding shipping. Shop, Company and Company group selection is the same as Cart checkout. Cart-specific waivers are never read for a Draft; no Draft ID is passed as a Cart ID. A later rule change is rechecked before PSP/stock while the resource is still a Draft. Disabled global settings stop this enforcement without granting purchase authority.

This applies to Store Buyer placement of accepted negotiated offers, including a Company Buyer Admin. It does not impose Buyer autonomy on a privileged merchant User's manual Admin Draft/Order workflows. Those workflows do not forge a commercial acceptance. Trusted backend module callers are privileged application code. The plugin adds no Store conversion route for non-negotiated Drafts.
