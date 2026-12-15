# Core — 1.1.0-beta.1

Coordinated offline candidate for Medusa **2.23.1**. Technical package: `@mantajs/core@1.1.0-beta.1`. This page describes source behavior, not a public npm release or a completed application qualification.

## Main features

Company and Buyer identity, Company groups, purchase context, Company carts, Orders, Company payment options and shared native-Draft negotiation. Company membership and Buyer authority are revalidated on operations. Commercial acceptance creates no Order, stock reservation or payment; authorized placement is separate.

## Upgrade and limits

Existing Company data is retained. Apply native migrations and requalify cart/Order, roles and accepted-offer placement against the exact application composition. B2C identity and Company purchasing context remain separate.

Back up persisted data before native migrations. Qualify fresh installation and upgrade/replay on disposable Factory data with the exact archives, frontend commit, backend build and seed recorded. Do not treat a metadata rewrite, source test, component fixture or old receipt as full application acceptance.

## Documentation and agent access

The package includes offline Markdown. The developer connection uses both Manta documentation MCP (`https://mantajs.com/docs/mcp`) and native Medusa documentation MCP (`https://docs.medusajs.com/mcp`). These are documentation services, not an operational B2B control API. Public site deployment and npm publication are separate release steps.
