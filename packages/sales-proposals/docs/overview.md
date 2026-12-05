> Unpublished release candidate: `@mantajs/sales-proposals@1.0.0` with `@mantajs/core@1.0.3`. Check the final distribution receipt for executed qualification and archive identities. Registry availability is not asserted.

# Sales Proposals: scope and lifecycle



A merchant prepares a private native Medusa Company draft. Explicit publication starts commercial follow-up; agreement converts that same native draft to an order. A Sales Proposal is not created directly from a separate create-proposal form.

Preparation, negotiation, ordered and closed are separate lifecycle stages. Publishing a revision and sending a transactional email are separate operations. Revisions, messages and expected actor belong to Core’s negotiation backend; payment terms require their own optional plugin.

This facade enables only the merchant origin. Installing `quotation` enables the other origin on the same engine. Core carts and native drafts remain available independently. The Documents and Purchase Rules plugins are separate capabilities; this facade does not require their renderers or impose a cart minimum on negotiated offers.
