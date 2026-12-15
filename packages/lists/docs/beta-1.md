# Wishlist, Company lists and Product lists — 1.1.0-beta.1

Coordinated offline candidate for Medusa **2.23.1**. Technical package: `@mantajs/lists@1.1.0-beta.1`. This page describes source behavior, not a public npm release or a completed application qualification.

## Main features

Personal wishlists belong to the Customer in the personal B2C workspace, exposed by a heart/Wishlist. Company lists are shared by active Company Buyers, with Save to list. Merchant Product lists are published B2B-only templates in their own catalog; copy to a Company list or add to the Company cart. Personal template read/copy/cart access is refused.

## Upgrade and limits

Technical scope values personal/company/template and settings keys remain unchanged. Admin Company lists and Product lists are separate entries; generic legacy list management retains its native permissions. Copies do not synchronize, freeze prices or reserve stock. Revalidate native prices, stock and Purchase Rules at cart transfer.

Back up persisted data before native migrations. Qualify fresh installation and upgrade/replay on disposable Factory data with the exact archives, frontend commit, backend build and seed recorded. Do not treat a metadata rewrite, source test, component fixture or old receipt as full application acceptance.

## Documentation and agent access

The package includes offline Markdown. The developer connection uses both Manta documentation MCP (`https://mantajs.com/docs/mcp`) and native Medusa documentation MCP (`https://docs.medusajs.com/mcp`). These are documentation services, not an operational B2B control API. Public site deployment and npm publication are separate release steps.
