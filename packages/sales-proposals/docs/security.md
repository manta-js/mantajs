# Security and trust

Every Store request needs a current active Buyer membership of the Company in the URL. A record ID alone does not grant access. Merchant routes need User authentication and the required native resource policies. Internal services/workflows assume a trusted server-side caller and do not make arbitrary frontend input safe.

The installed facade activates its origin. It does not enable access to another Company's records, allow a native draft conversion to bypass agreement, or permit edits of a published snapshot through a generic Order endpoint. Shared native guards and Core purchase holds remain active.

Do not expose internal notes, delivery/provider errors, hold ownership details or payment policy internals in Store projections. Published snapshots are the buyer-facing source for a revision. Never trust a client-provided company_id, creator metadata or draft provenance without authoritative binding.

Vite UI exports are client code only. Keep email credentials and storage signing keys in server provider configuration. Signed document access is separate from commercial visibility.
