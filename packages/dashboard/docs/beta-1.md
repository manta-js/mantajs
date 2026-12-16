# Dashboard 1.1.0-beta.1

The private Manta distribution includes Dashboard and Core for Medusa 2.23.1. Merchants review company applications, manage buyer access and find company orders. The active commerce mode determines whether the personal shopping space is also available. Registered routes and native permissions determine which pages are visible.

Use a fresh application and a dedicated database. Navigation does not grant API permission. This distribution excludes negotiation, approval limits and deferred payment providers.

## Documentation and agent access

The package includes offline Markdown. The developer connection uses both Manta documentation MCP (`https://mantajs.com/docs/mcp`) and native Medusa documentation MCP (`https://docs.medusajs.com/mcp`). These are documentation services, not an operational B2B control API. Public site deployment and npm publication are separate release steps.

Open a buyer in the Manta Dashboard to see their role alongside each company. The same buyer can be an Admin at one company and a Member at another. Membership status is shown separately.
