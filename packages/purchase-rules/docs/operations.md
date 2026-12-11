# Operations and recovery

Merchant changes are approved decisions retained as versions, not automatically compensated after a later workflow failure. Retry an identical request key after response loss. A409 means reload current policy before creating another decision. Null creates an audited inheritance decision; it does not delete history.

Back up both policy version tables and native Company/Buyer/cart links. Test install and upgrade on disposable data before production. Existing carts read current rules at checkout. Invalid totals, unavailable registered services and malformed policy data fail closed. Do not use cart metadata to waive restrictions.

Removal must stop new plugin use while preserving retained history. Migrations refuse destructive rollback on nonempty audit. No automatic table reset or demo reset is provided. Runtime activation/deactivation and capabilities are coordinated by the host; physical package presence alone is not proof of enforcement.

Feature activation is persisted by this plugin and exposed through its Core extension metadata. When disabled, existing rules/history remain readable, Store values become neutral with `enabled:false`, enforcement stops and new rule/exception writes are refused. Re-enable through the host B2B feature settings.
