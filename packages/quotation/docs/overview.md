> Unpublished release candidate: `@mantajs/quotation@1.0.0` with `@mantajs/core@1.0.3`. Check the final distribution receipt for executed qualification and archive identities. Registry availability is not asserted.

# Quotation: scope and lifecycle



A Company buyer requests a quotation from a cart and may include a message. The merchant responds in the same negotiation record; responding does not create a separate Sales Proposal.

Preparation, negotiation, ordered and closed are separate lifecycle stages. Publishing a revision and sending a transactional email are separate operations. Revisions, messages and expected actor belong to Core’s negotiation backend; payment terms require their own optional plugin.

This facade enables only the customer origin. Installing `sales-proposals` enables the other origin on the same engine. Core carts and native drafts remain available independently. The Documents and Purchase Rules plugins are separate capabilities; this facade does not require their renderers or impose a cart minimum on negotiated offers.
