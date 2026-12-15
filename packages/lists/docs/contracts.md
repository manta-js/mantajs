# Data, security and backend extension contracts

## Persistence and ownership

| Model | Stored data and constraints |
| --- | --- |
| `saved_list` | ID, scope, Customer/Company owner IDs, title, template publication, timestamps and soft deletion |
| `saved_list_item` | Independent ID, list foreign key, variant reference, quantity and timestamps |
| `lists_settings` | The singleton usage flags, ID `lists_settings` |

A personal list has one Customer and no Company; a Company list has one Company and no Customer; a template has neither and is merchant-managed. Only templates can be published. SQL constraints enforce those combinations, title length and integer quantities. A partial unique index prevents duplicate active variants per list. Soft-deleting an item permits adding that variant again.

The local list-item relationship is a database foreign key. External owner/variant references do not create price, inventory or external-module foreign-key snapshots. Owner deletion does not automatically purge Lists records. Native authenticated Customers must still exist; Company access is checked against current active membership. Authorized merchants can manage retained lists. The application owns backup, retention and any separately approved purge process.

## Copy and cart boundaries

Copying creates a new list and new item records in one native module transaction. It copies variant IDs/quantities, not publication, ownership, price or stock. A failing item aborts that copy; the source and other copies remain independent.

Personal cart transfer acquires the native cart-ID lock, revalidates the Customer, then rereads owner, Company bindings, Company metadata, completion and allowed sales channel. Only then does it invoke the native batch add-to-cart subworkflow. The parent owns the authorization/write/compensation lock interval. Company transfer delegates to Core's Company cart workflow and its current Company/Buyer/cart guards.

Lists does not replace Core's native validation hook or reimplement pricing/inventory/purchase-policy engines. Native workflows own their transaction/compensation semantics. Release qualification must exercise persisted cart state, failed batches and lost responses against the exact application composition; a source unit or module migration test is not that acceptance proof.

## Public package exports

| Import | Purpose |
| --- | --- |
| `@mantajs/lists/modules/lists` | Native module registration; default Module export and `LISTS_MODULE` |
| `@mantajs/lists/extensions` | `listsExtension()` for the real Core extension contract |
| `@mantajs/lists/workflows` | `addPersonalListToCartWorkflow` |
| `@mantajs/lists/lib/policy` | Pure validation/access/selection helpers |
| `@mantajs/lists/lib/settings` | Privileged backend settings/module access |
| `@mantajs/lists/admin` | Compiled native Admin extension bundle |
| `@mantajs/lists/docs/*` | Offline reference pages |

Backend/module exports include declarations. The `lib/*` mapping also includes route implementation helpers; those are not an authentication bypass for untrusted callers. Prefer the HTTP contract for storefronts.

`addPersonalListToCartWorkflow(container).run({input})` accepts:

```ts
{
  cart_id: string;
  customer_id: string;
  sales_channel_ids: string[];
  items: { variant_id: string; quantity: number }[];
}
```

This is a privileged backend primitive. The caller must authenticate the Customer, authorize the source list and selection, derive trusted publishable sales-channel IDs, and validate item quantities. Never take the actor or sales-channel allowlist from an untrusted request body. If embedding workflows as substeps, follow native Medusa lock ownership conventions.

Module CRUD is privileged infrastructure. Calling generated CRUD or backend helpers directly does not enforce Store ownership, Customer authentication, Company membership or Admin policies. Keep these boundaries when writing an application integration.

## Features and lifecycle

Workflow discovery synchronously registers the Lists extension after modules initialize. Registration requires Core and Lists; it fails closed on a missing prerequisite. The extension exposes the global Lists feature and the exact public capability GET exception for private commerce. It does not declare a broad public Store prefix.

There are no Lists-scheduled jobs or custom payment/mail providers. There is no public sharing link, per-list access-role editor, automatic synchronization of copies, fixed-price list or inventory reservation.

The new [Cart intent workflow](cart-intents.md) holds the same native Cart lock across live source/destination authorization and its nested child. It stores the complete server-derived binding for86400 seconds. The helper is consumed from the validated Core 1.1.0-alpha.3 candidate exposing `@mantajs/core/lib/cart-line-item-intents`; older Core builds lacking that public helper cannot install this edition.


## Personal identity selection

Personal Lists are owned by a native Customer identity, including one also linked as a Buyer. Merchant selection uses `/admin/lists/personal-owners` and its minimal detail route, requiring both native `store:read` and `customer:read` in a global merchant context. The public Customer module owns native search, count, sorting and pagination; no Buyer role becomes a personal-list access rule. Company and native B2C directory boundaries remain intact. Filter and creation keep native Combobox/RHF controls and shared asynchronous twenty-row lookup. The existing immutable-owner write contract is unchanged.
