# Developing a Manta application

This application uses native Medusa APIs, modules, links, Query and workflows. Core provides company membership, access and purchasing. Check the commerce mode in medusa-config.ts and the matching manta key in next.config.ts if a storefront is present. Core and Dashboard are included. Sales Proposal, Approvals and direct Stripe test support are preselected. Check manta.project.json for the selected options. With no Stripe credentials checkout uses PP System.

Connect documentation from the project root:

```sh
npm run docs:connect -- --client codex
# Or: --client claude / --client cursor
# Optional: --manta-only
```

The default connects Manta and Medusa. The configurator writes only project configuration, retains existing entries and avoids duplicate URLs. Install your chosen client separately. Review project trust and MCP approvals in that client; the configurator does not approve tools or trust a repository.

Use Medusa documentation for native primitives, API contracts and extension guides. Use Manta documentation for Company permissions, Core, Dashboard and the installed plugins. For a mixed task, consult both sources and cite their relevant versioned pages. Example: add a native Medusa product attribute while respecting Manta Company catalogue permissions.

MCP documentation endpoints: https://mantajs.com/docs/mcp and https://docs.medusajs.com/mcp. These expose documentation, not operational B2B access. If Medusa MCP is unavailable, use https://docs.medusajs.com/llms.txt and official Markdown/search pages, and state that its MCP connection remains missing. Do not send documentation feedback without explicit authorization.

Configuration does not prove a live connection. In the chosen client, verify both servers, search/read each corpus, and check a task crossing native Medusa and Manta contracts. Local source access and execution permissions remain controlled by your development environment.
