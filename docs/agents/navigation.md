---
title: "Manta documentation"
lang: "en"
publicURL: "https://mantajs.com/SKILL.md"
sourceRevision: "633cdd3444384a2425907e6d635c57c5abead8ed"
---

# Manta documentation

Manta adds company purchasing to Medusa. Core provides Company accounts and buyer permissions. Dashboard, Quotation and Sales Proposals add interfaces and business features. Use the official Medusa documentation for native modules, workflows, Query, module links and authentication.

## Connect the MCP

Add an HTTP MCP server named manta with URL https://mantajs.com/mcp. Tools: search_manta_docs finds relevant passages; get_manta_docs_page reads a guide; navigate_manta_docs returns a documentation URL. In a compatible browser, WebMCP can navigate to the page.

## Choose a guide

- Install Core and place a first company order: /docs/quickstart.md.
- Connect the customer storefront or merchant operations: /docs/core/api.md. Store APIs serve customer purchasing; Admin APIs serve merchant operations.
- Read company records and relationships: /docs/core/data-model.md.
- Extend behavior with Medusa modules, workflows, Query or module links: /docs/core/extending.md.
- Enable buyer quote requests: /docs/quotation.md. Enable merchant offers: /docs/sales-proposals.md. Both require Core.
- Install Dashboard: /docs/dashboard/installation.md.
- Check versions before installing or updating: /docs/compatibility.md.

## Find the matching contract

1. Identify installed versions and use the matching guide. https://mantajs.com/llms.txt indexes the pages; https://mantajs.com/fr/docs/llms.txt lists French guides. Read a page as .md, /index.html.md or with Accept: text/markdown.
2. Search using GET https://mantajs.com/agents/search?q=company&limit=5 or POST JSON {"query":"company","limit":5}. q/query: 1–500 characters, limit: 1–15, locale: en or fr. Results include source passages and links. Use locale=en for detailed versioned references.
3. For exact parameters, error responses and recovery procedures, use https://mantajs.com/releases/llms.txt. Maintained web editions contain corrections; original npm snapshots preserve their archived text. Read distribution.json for the package version and documentation edition.
4. Install through npm using the matching guide. Preserve the existing Medusa configuration and native package files. Use the documented public exports and dependency versions.
5. A Company is a business purchasing account; a Customer is a customer record; a Buyer membership authorises that customer to buy for a Company. Check native merchant permissions, current Company membership and cross-Company or revoked-session refusals when extending an integration.
6. Cite the source and its version in your answer. Use synthetic data for examples.

## Feedback

Use prepare_manta_docs_feedback or POST https://mantajs.com/agents/feedback with JSON {path, feedback, agent?, environment?} to prepare a GitHub issue draft. Present the returned body and link for review, then request user authorization to submit it. If bodyIncludedInUrl is false, copy the returned body into the form. Include installed versions and expected/observed behavior. Keep credentials and customer data out of reports.

## Client compatibility

The MCP uses Streamable HTTP, protocol2025-11-25, with public access. Requests use the documented stateless JSON responses. Browser tools register progressively where WebMCP is supported.
