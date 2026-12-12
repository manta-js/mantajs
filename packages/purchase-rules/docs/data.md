# Data and resolution

`purchase_minimum_version` retains the historical shop/company/cart amount audit, including actor type, reason, request key, fingerprint and per-policy version. No old rows are rewritten by this port.

`purchase_rule_version` stores append-only rule versions: key/name/kind, product/optional variant/currency, audience plus JSON `{ids:[]}`, nullable decimal value, version and merchant audit. Unique(key,version) and unique(request_key) enforce concurrent edits and replay. Latest versions, including null, are read; an earlier nonnull value never reappears after a newer null version. Public APIs expose arrays for audience IDs. Generated internal CRUD is privileged infrastructure, not a customer API.

Resolution: find latest version per list, filter exact product/currency and current Company/group membership; select the smallest explicit targeted value; otherwise use explicit default; otherwise quantity1/amount0 with source none. Ties use lexical rule key deterministically. Default keys are canonical per kind/product/currency and optional variant. Existing product default keys remain identical. Dimensions are immutable under a key. Null removes the value from comparison and inherits; quantity0 is invalid, amount0 is meaningful.

Compatibility: old Company amount policies participate as targeted company lists. Old shop policy is fallback. A new explicit amount default supersedes the old shop fallback. The smallest new targeted list / old Company value wins. A matching merchant cart exception remains final priority. A cart moved to another Company never inherits that exception.

Quantities aggregate only identical native variant IDs and must be exact multiples of the resolved lot. Different variants never combine. Native merchant custom lines without a variant have no product quantity rule. Missing referenced variants and nonpositive/noninteger quantities fail closed. A lot of2 accepts2/4/6, while two units of one variant and one unit of another variant of lot2 are refused. Existing carts are revalidated on mutation and checkout against current rules.

Current rule heads are read in one PostgreSQL DISTINCT ON statement, filtered by requested product IDs or amount currency, avoiding offset pagination across concurrent policy appends. Full audit versions are fetched only for the selected Admin history. The singleton purchase_rules_settings flag defaults to enabled when absent.

## Variant migration

Migration20261212222000 adds nullable variant_id without changing old values, audit versions, request keys or fingerprints. Old product quantity rules become inherited per-variant multiples at runtime. There is no cross-module SQL lookup and no database fan-out. New explicit variant rules verify native product association at write time. Existing carts must be corrected explicitly if their quantities are no longer multiples; no silent adjustment occurs. Rollback refuses to remove nonempty variant identities. Amount policy data and semantics remain unchanged.
