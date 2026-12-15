# B2B settings navigation — candidate 1.1.0-alpha.3

Dashboard groups the permitted settings entries already registered by Core and Company-specific plugins. It does not create backend settings, enable a module, or grant access to a page.

The B2B group contains Commerce and Company Access first, followed by registered Quotation, Sales Proposals, Purchase Rules and Company Credit entries. Routes below `/settings/b2b/` also belong to this group. Duplicate routes are shown once. Native General settings keep their placement. Generic Bank Transfer and Documents settings retain their extension placement and remain usable independently of Company commerce when their plugins support it.

Core and the plugins own the pages and persisted configuration. Native permission and feature guards remain effective on direct navigation and API calls. The same Core pages can be registered in the native Medusa Admin without Dashboard; this grouping is a Dashboard presentation change.

Qualify the rebuilt candidate in both Admin compositions: permitted and refused roles, absent and disabled plugins, direct links, keyboard navigation and narrow screens. This note describes the intended behavior; it is not a browser or release receipt.

## Commerce navigation

Orders, Sales proposals and Carts appear in that order. Companies groups Company groups, Company credit and Company lists. Payments provides the native B2B payment overview; Bank transfer is its Company-scoped child. Product lists are merchant-prepared catalog entries distinct from personal wishlists and Company lists. Purchase Rules exposes quantity multiples and order minimum policies. Account Manager is a Company sidebar field below Billing address. These entries preserve native authorization and installed-capability guards.
