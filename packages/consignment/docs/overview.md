# Consignment: scope and responsibilities

> Historical edition: `@b2b/consignment@0.7.0` for Medusa **2.23.0**. Executed component, archive-consumer, HTTP/SQL and browser scenarios and remaining qualification limits are recorded in the compatibility matrix. See [compatibility](compatibility.md) and [installation](installation.md). Historical 2.22.x evidence below remains tied to its original candidate.


Manage company deposit stores, deposits, reported sales, unsold returns and audited stock counts. Core supplies companies; native Inventory remains the sole current-stock authority. Native Fulfillment owns logistics dates and native Order/Pricing owns reported sales prices.

A deposit request reserves warehouse goods, ships them out and receives them into a company store. Unsold return moves stock in the opposite direction through a native Fulfillment, without an Order Return or refund. A sales report records already sold quantities and creates one native pending Order without inventing customer/payment details. A count freezes expected/current stocked quantities and requires a merchant explanation for nonzero variance. These are merchant operations, not automated retail transactions. No duplicate stock balance, transit ledger, damaged-goods service or carrier connectivity is included.

See [use cases](use-cases.md) for supported/extension boundaries and [compatibility](compatibility.md) before adoption.
