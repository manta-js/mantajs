# Data and ownership

Core’s negotiation backend retains the historical module key `b2b_proposition_management` and its existing Proposition, QuoteSettings, QuoteMessage, CartTransfer, CommercialEvent, FollowupEntry and InternalNote tables. Offer delivery has its separate shared module. Existing record IDs, native draft IDs, history and published snapshots are preserved.

This facade creates no duplicate negotiation entity and does not copy historical rows. Core also owns Company/Buyer, CartContext, OrderContext, purchase holds and generic cart-to-draft preparations. Native Order remains the commercial draft/order.

The runtime feature registration belongs to the module instance and is rebuilt from installed facades on startup. It is not an instruction to rewrite historical record origins or mark unavailable-origin records closed.

Back up the database and private files before an upgrade. Contact details and message history are personal data; retention and deletion must respect the host application's documented policy. Do not delete a native draft independently of its negotiation.


Core 1.0.4 adds persisted terminal cancelled status without rewriting historical rejected/withdrawn records. Cancellation retains source/draft/snapshots/history and closes follow-up. Its additive migration refuses rollback while cancelled rows exist. Native pending editor state is distinct from a saved commercial revision. The payment display is a read-only projection of the native linked Order, never a new stored paid flag.
