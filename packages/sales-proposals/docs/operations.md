# Operations and upgrades

Core 1.0.3 owns the negotiation storage, historical module identities, migrations and shared recovery jobs. Register Core once and each installed facade once. Do not register the former proposition-management plugin alongside Core; preserve the database and private-file backups before upgrade. No duplicate ORM module or historical row import is required.

The facade itself owns no database migration or recovery job. Its workflow bootstrap activates its origin before requests. A missing/incompatible Core or duplicate capability registration fails startup. Removing a facade disables its origin without deleting negotiations; Core retains their history. Removing data is a separate retention decision.

The shared jobs recover cart transfers and process explicit offer deliveries under the Core negotiation contract. Inspect needs_recovery/conflict states through supported APIs; never manually release a cart hold when a draft may exist. Generic Core cart-to-draft preparation and a negotiated offer are distinct operations.

Monitor failed/recovering transfers, uncertain notification attempts, queue age, stale revisions and authorization refusals. Publication is not email delivery. Preserve native locking, File/Notification/payment provider configuration and shared job scheduling. Follow the installed Core docs/negotiation/operations.md for recovery and upgrade constraints.

Final archive qualification supplies migration, HTTP/browser and operation evidence. No external-provider reliability, SLA or volume claim is inferred from historical receipts. Report sanitized version/hash/scenario details without tokens or private customer data.

## Admin actions and retention

Commercial dossiers preserve their history. There is no dossier Delete or soft-delete action in this facade. Use Reject request for a quotation or Withdraw for a sales proposal where the current state permits it. The draft bound to a dossier cannot be deleted or converted through the ordinary native actions; buyer acceptance uses the negotiation conversion contract. Deleting an unbound Company draft is a separate Core action.

Rejected dossiers can be edited into a new private revision. A confirmed dossier keeps its conversation available but cannot be commercially edited or converted again. A draft quotation cannot be rejected until it leaves private preparation; an expired offer requires a new revision. The Core validates state and revision for every write, including writes from an older browser tab.

The Items form's Save (or Ctrl/Cmd+Enter) validates every open line editor, applies its changes, then confirms the draft edit. A field validation or line write failure keeps confirmation from running; correct the displayed error before trying again. Saving one draft does not submit another draft's open lines. Publication preserves the configured expiry unless it is explicitly changed or cleared. Email delivery is a separate explicit request; retrying an ambiguous attempt in the same browser session reuses its key. If browser session storage is unavailable, that retry key lasts only for the current JavaScript context.

In the bound draft, Edit company shipping address can keep the current address and change only Phone override. A replacement address must be selected by its registered Company ID. A changed non-empty phone is sent explicitly; leaving the field blank does not request deletion of the existing phone. The delivery phone is required before publication. In a private Core draft, set it in Edit shipping address before using Make available / share.

Existing custom item titles are read-only in the Items editor because the native draft update APIs do not support renaming. Replace the item to change its title. The Add custom item form still accepts a title for a new item.

Promotion Save waits for pending additions and removals, then requests and confirms the draft edit. A rejected change stops an already queued Save; the drawer remains available for correction. The editor uses draft edit routes and never substitutes a draft ID into a global Order Edit request.
