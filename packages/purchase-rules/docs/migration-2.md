# Migrating quantity rules to the coordinated 1.1.0-alpha.3 suite

The coordinated `1.1.0-alpha.3` candidate changes eligibility from earlier product-minimum editions to an independent purchase multiple for each variant. This is a behavioral upgrade requiring explicit requalification, regardless of the suite version number. The retained filename `migration-2.md` reflects the earlier development label, not a package version. It does not create bundles, alter per-unit prices or stock, or change order amount thresholds.

| Existing rule value 2 | Published 1.x product minimum | 1.1.0-alpha.3 variant lot |
| --- | --- | --- |
| Variant M: 2 units | Meets the minimum | Valid: one lot |
| Variant M: 3 units | Meets the minimum | Refused: not a multiple of 2 |
| Variant M: 4 units | Meets the minimum | Valid: two lots |
| Variant M: 1 + variant L: 1 | Combined product quantity meets 2 | Refused: each variant must meet its own lot |

A lot of 32 permits 32, 64, 96 per variant. Different variants never combine. Multiple lines of the same variant are evaluated together. Without an applicable quantity rule, the lot is 1. No automatic rounding or quantity correction occurs.

Existing product rules keep their values and audited history. Their nullable `variant_id` means an inherited lot applied separately to each variant of that product. They remain editable. Create a new rule to target a specific native variant; changing an existing rule's product or variant identity is refused. Existing Store defaults, all-B2B lists, Company groups and Company audiences keep their resolution: the lowest applicable targeted value wins; defaults are fallback values when no targeted list has a value. A variant Store default can replace the inherited product Store default.

Back up the rule and amount audit history before upgrading, apply native migrations, and qualify existing carts on disposable copies. A cart accepted by 1.x may now be refused on mutation or purchase validation. Recheck the affected variants and adjust quantities to their displayed lots. Qualify both storefronts, current/negotiated carts and the exact installed Core integration before promotion; historical tests or screenshots do not qualify the new contract.

Order minimum amounts, currencies, merchandise basis after discounts excluding tax/shipping, and audited merchant cart amount exceptions are unchanged. Company credit remains a settlement. B2C remains unaffected.

## Accepted offers

The existing amount values, exact currency and targeted selection rules are preserved. Enforcement now also applies when a Company Buyer places an accepted negotiated offer through Core’s native Draft gateway. The agreement itself creates no Order. Both Buyer roles obey variant lots and the merchandise minimum at placement; no Cart waiver transfers to a Draft. Requalify accepted offers before rollout. Privileged merchant User manual Admin Draft/Order operations remain explicit and do not forge Buyer acceptance or autonomy.
