# Personal wishlists, Company lists and Product lists

Lists keep references to product variants and positive whole quantities. They do not save a price or reserve stock. A connected storefront uses the buyer's current purchase context when transferring a list to a cart.

Personal storefront navigation uses a heart and Wishlist; Company product actions use Save to list. These labels do not change the technical scope values.

## Choose the owner

Sign in before using lists. In your personal workspace, each list belongs to your Customer account. In a Company workspace, lists are shared by all currently active buyers of that Company. Access to one Company does not grant access to another. Guest and public-link sharing are not supported.

For example, Alex Morgan can keep a personal “Running kit” list and a separate “Monthly restock” list shared with colleagues at Northstar Sports. These are fictional examples; their ownership remains separate.

## Create and maintain several lists

In a storefront integrated with Lists, open Lists in the intended workspace, create a titled list, then add product variants and quantities. A product-page integration can also save a variant to an existing list. You can rename a list, change quantities and remove individual lines or the entire list.

Each active variant appears once in a list. Update its quantity rather than creating a duplicate. Quantities are whole numbers from 1 to 10,000. An unavailable or deleted variant may remain as a saved reference; transferring it to a cart will fail the current native checks.

## Add selected lines or the whole list

Select the required lines and choose the selection action, or add the entire list. An empty selection and references outside this list are refused. The destination must be your active personal cart or the active cart of the selected Company, in the current sales channel.

The native cart workflow recalculates prices and validates availability and purchase policies. Lists never supplies a frozen unit price. A transfer leaves the source list unchanged. The application must report the native failure rather than a partial-success message. For retryable gestures, use the [Cart intent endpoint](cart-intents.md): keep the gesture UUID when a response is lost. Pending is unconfirmed; reconcile before a new gesture. Distinct gestures remain additive. The legacy Cart endpoint has no deduplication.

## Use merchant templates

Published Product lists appear in their own catalog in the Company workspace. Add selected lines or the entire Product list to that Company cart, or copy it into a new Company list when Company-list usage is enabled. Product lists are unavailable in the personal workspace, including direct read, copy and cart actions.

A copy has its own owner, title and line records. Later edits to the template or source list do not update copies. Templates are read-only for customers; the merchant controls their content and publication. Draft templates are hidden from Store customers.

## Merchant management

Open `/app/company-lists` for Company lists or `/app/product-lists` for merchant Product lists. The compatible `/app/lists` route retains its all-scope permissions. The table shows all list types, owner names and template publication. Search titles or list IDs, filter by type/publication/Company, and filter by Customer in personal scope. Lists and owner-option requests use twenty-row pages. Owner names are plain text; opening a row opens its list. Select personal scope before adding a Customer filter. Clearing all filters returns to the first results page.

Create a personal list, Company list or template using the native drawer. Details show current product/variant references, SKU and quantity. Edit the title, add products, change quantities, remove lines and publish/unpublish templates. Deletion uses a native confirmation. Copies and existing carts remain separate.

## Enable the required usages

Under `/app/settings/lists`, manage four independent switches: global Lists, personal lists, Company lists and merchant templates. Disabling preserves lists and items; merchant management remains available.

A published template can still be added directly to a cart when template usage is enabled but owned-list usage is disabled. Copying that Product list additionally requires Company-list usage. Global disabling closes all Store usage without resetting the other switches.

Merchant access requires native `store:read` or `store:update` as appropriate. Native owner and variant pickers retain their resource read permissions. Detailed contracts and refusal cases are in the [API reference](api.md).
