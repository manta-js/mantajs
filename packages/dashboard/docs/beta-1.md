# Dashboard — 1.1.0-beta.1

Coordinated offline candidate for Medusa **2.23.1**. Technical package: `@mantajs/dashboard@1.1.0-beta.1`. This page describes source behavior, not a public npm release or a completed application qualification.

## Main features

Native Admin composition and navigation across B2C, B2B and shared catalog. B2B Orders, Sales proposals and Carts are siblings. Companies contains Company groups, Company credit and Company lists; Payments contains Bank transfer; Product lists is a separate catalog concept. Account Manager appears below Billing address on Company details.

## Upgrade and limits

Navigation does not grant API permission. The native Admin composition and Dashboard composition require independent checks of registered pages, disabled modules and permitted/refused roles.

Back up persisted data before native migrations. Qualify fresh installation and upgrade/replay on disposable Factory data with the exact archives, frontend commit, backend build and seed recorded. Do not treat a metadata rewrite, source test, component fixture or old receipt as full application acceptance.

## Documentation and agent access

The package includes offline Markdown. The developer connection uses both Manta documentation MCP (`https://mantajs.com/docs/mcp`) and native Medusa documentation MCP (`https://docs.medusajs.com/mcp`). These are documentation services, not an operational B2B control API. Public site deployment and npm publication are separate release steps.
