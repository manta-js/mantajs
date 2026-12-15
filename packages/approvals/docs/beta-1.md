# Approvals — 1.1.0-beta.1

Coordinated offline candidate for Medusa **2.23.1**. Technical package: `@mantajs/approvals@1.1.0-beta.1`. This page describes source behavior, not a public npm release or a completed application qualification.

## Main features

Company Employee purchase authorization using configured thresholds and decisions. Approval follows current Company roles and the real order-placement boundary; commercial acceptance itself creates no Order.

## Upgrade and limits

Installation alone grants no purchase authority. Preserve decision/audit history and requalify monthly limits, concurrent purchases and recovery using current persisted settings. Approvals is not a payment provider.

Back up persisted data before native migrations. Qualify fresh installation and upgrade/replay on disposable Factory data with the exact archives, frontend commit, backend build and seed recorded. Do not treat a metadata rewrite, source test, component fixture or old receipt as full application acceptance.

## Documentation and agent access

The package includes offline Markdown. The developer connection uses both Manta documentation MCP (`https://mantajs.com/docs/mcp`) and native Medusa documentation MCP (`https://docs.medusajs.com/mcp`). These are documentation services, not an operational B2B control API. Public site deployment and npm publication are separate release steps.
