# Purchase Rules — 1.1.0-beta.1

Coordinated offline candidate for Medusa **2.23.1**. Technical package: `@mantajs/purchase-rules@1.1.0-beta.1`. This page describes source behavior, not a public npm release or a completed application qualification.

## Main features

B2B independent variant quantity multiples, Company/group/all-B2B audiences, minimum merchandise amount per currency and audited merchant cart amount exceptions. Quantity multiple six permits six, twelve and eighteen; seven is rejected. Storefront steppers use the effective lot and no manual numeric quantity input.

## Upgrade and limits

This is a behavioral migration from earlier aggregated product minima. Apply native migrations and qualify existing carts and accepted offers. No silent rounding. Variants do not combine; Cart exceptions do not transfer to negotiated Drafts. See migration-2.md, whose filename preserves a development label.

Back up persisted data before native migrations. Qualify fresh installation and upgrade/replay on disposable Factory data with the exact archives, frontend commit, backend build and seed recorded. Do not treat a metadata rewrite, source test, component fixture or old receipt as full application acceptance.

## Documentation and agent access

The package includes offline Markdown. The developer connection uses both Manta documentation MCP (`https://mantajs.com/docs/mcp`) and native Medusa documentation MCP (`https://docs.medusajs.com/mcp`). These are documentation services, not an operational B2B control API. Public site deployment and npm publication are separate release steps.
