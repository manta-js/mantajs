# Data and resolution

`purchase_minimum_version` retains the historical shop/company/cart amount audit, including actor type, reason, request key, fingerprint and per-policy version. No old rows are rewritten by this port.

`purchase_rule_version` stores append-only rule versions: key/name/kind, product/currency, audience plus JSON `{ids:[]}`, nullable decimal value, version and merchant audit. Unique(key,version) and unique(request_key) enforce concurrent edits and replay. Latest versions, including null, are read; an earlier nonnull value never reappears after a newer null version. Public APIs expose arrays for audience IDs. Generated internal CRUD is privileged infrastructure, not a customer API.

Resolution: find latest version per list, filter exact product/currency and current Company/group membership; select the smallest explicit targeted value; otherwise use explicit default; otherwise quantity1/amount0 with source none. Ties use lexical rule key deterministically. Default keys are canonical per kind/product/currency. Dimensions are immutable under a key. Null removes the value from comparison and inherits; quantity0 is invalid, amount0 is meaningful.

Compatibility: old Company amount policies participate as targeted company lists. Old shop policy is fallback. A new explicit amount default supersedes the old shop fallback. The smallest new targeted list / old Company value wins. A matching merchant cart exception remains final priority. A cart moved to another Company never inherits that exception.

Quantities aggregate all native variants by product ID, not per variant. Native merchant custom lines without a variant have no product quantity rule. Missing referenced variants and nonpositive/noninteger quantities fail closed. An atomic multi-variant add may be needed when each variant is individually below the product minimum. Existing carts are revalidated on mutation and checkout against current rules.

Current rule heads are read in one PostgreSQL DISTINCT ON statement, filtered by requested product IDs or amount currency, avoiding offset pagination across concurrent policy appends. Full audit versions are fetched only for the selected Admin history. The singleton purchase_rules_settings flag defaults to enabled when absent.
