# Purchase Rules

[Coordinated Beta features and migration limits](beta-1.md)

Candidate1.1.0-alpha.3 for Medusa2.23.1 and Manta Core 1.1.0-alpha.3 candidate. See [compatibility](compatibility.md) for qualification limits, [installation](installation.md), [API](api.md), [data](data.md), [security](security.md), [extensions](extensions.md), [use cases](use-cases.md), [operations](operations.md), [release](release.md), and [French overview](fr.md).

Quantity multiples default to1 per variant. A lot of2 accepts2/4/6 and rejects3. Quantities of different variants never combine. Product rules are inherited lot sizes for each variant; an explicit variant shop default replaces inheritance from the product shop default. Rules target all B2B companies, company groups or explicit companies. The smallest value among applicable targeted lists wins. Product/store defaults are considered only when no targeted list has an explicit value. Group size is irrelevant. Null inherits; amount0 disables. Quantity0 is invalid.

No amount rule means no order constraint. Amounts use major currency units, exact currency, and native `item_total - item_tax_total` after discounts excluding tax/shipping. Company credit is a settlement and does not change this basis. Cart merchant exceptions override amounts only and remain bound to the Company for which they were approved.

B2C is unchanged. Purchase rules do not define price lists, promotions, bundles or approval roles. Prices and stocks remain per unit. Quantity checks apply on B2B cart mutations/purchase validation. Amount checks apply at Company cart checkout and Buyer placement of an accepted negotiated offer through Core’s typed Draft gateway. Company Buyer Admin and Employee both respect these rules. Merchant Admin manual Draft/Order workflows remain explicit privileged operations; they do not impersonate a Store Buyer.

Feature activation is persisted by this plugin and exposed through its Core extension metadata. When disabled, existing rules/history remain readable, Store values become neutral with `enabled:false`, enforcement stops and new rule/exception writes are refused. Re-enable through the host B2B feature settings.

In Admin **Settings → Purchase rules**, create a **Variant purchase lot** by selecting a native product and then one of its variants. A lot of 2 previews 2, 4, 6; a lot of 32 previews 32, 64, 96. Choose the existing Store fallback, all B2B, Company group or Company audience and record a reason. Edit/history retain the variant and lot independently from order minimum amounts. Existing product fallback rules remain editable and apply to each variant separately.

The page separates targeted variant lots/order minimums from order defaults and cart exceptions. Search companies and Company groups by name, and products/variants by their native names/SKUs; selected targets remain named when editing. For an exception, search the real Company carts by company or buyer and select an unfinished cart; its currency is selected from that cart. No Company or Cart ID transcription is required. Native resource permissions still govern these names and pickers; an unavailable target remains explicit. Every write retains the mandatory reason, version and native audit actor. A cart exception affects its amount minimum only: it never waives a variant lot or changes another Company's carts.
