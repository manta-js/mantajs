# Public Manta documentation

`en/` and `fr/` are the canonical, editable Markdown sources for the current public guides. They include the published installation examples, APIs, concepts, compatibility and release notes. Each page records its language and public URL in frontmatter. Root-relative documentation links have been adapted for reading the sources in the repository; published media remain linked to mantajs.com.

The solution entry and trial guide describe the candidate Manta application. Published package installation and API references retain their existing contracts. Updating these source files does not deploy mantajs.com. Start by discovering Manta, trying a prepared installation, understanding the customer journey, then developing its components.

| Guide | English | Français |
| --- | --- | --- |
| Manta documentation | [Manta documentation](en/index.md) | [Documentation Manta](fr/index.md) |
| Quickstart | [Quickstart](en/quickstart.md) | [Démarrage rapide](fr/quickstart.md) |
| Published package setup | [Manual setup and first company order](en/quickstart/published-packages.md) | [Configuration manuelle et première commande entreprise](fr/quickstart/published-packages.md) |
| Understand Manta | [Understand Manta](en/manta/concepts.md) | [Comprendre Manta](fr/manta/concepts.md) |
| Accounts and admission | [Accounts and admission](en/manta/accounts-access.md) | [Comptes et admission](fr/manta/accounts-access.md) |
| Invite colleagues | [Invite colleagues](en/manta/invitations.md) | [Inviter des collègues](fr/manta/invitations.md) |
| Personal and company contexts | [Personal and company contexts](en/manta/commerce-modes.md) | [Contextes personnel et entreprise](fr/manta/commerce-modes.md) |
| Catalogue, carts and orders | [Catalogue, carts and orders](en/manta/purchasing.md) | [Catalogue, paniers et commandes](fr/manta/purchasing.md) |
| Develop and compose | [Develop and compose](en/manta/development.md) | [Développer et composer](fr/manta/development.md) |
| Manta Core | [Manta Core](en/core.md) | [Manta Core](fr/core.md) |
| Install Core | [Install Core](en/core/installation.md) | [Installer Core](fr/core/installation.md) |
| Core concepts | [Core concepts](en/core/concepts.md) | [Les concepts de Core](fr/core/concepts.md) |
| Core data model | [Core data model](en/core/data-model.md) | [Le modèle de données de Core](fr/core/data-model.md) |
| Core API | [Core API](en/core/api.md) | [L’API de Core](fr/core/api.md) |
| Customise Core | [Customise Core](en/core/extending.md) | [Personnaliser Core](fr/core/extending.md) |
| Core compatibility | [Core compatibility](en/core/compatibility.md) | [Compatibilité de Core](fr/core/compatibility.md) |
| Manta Dashboard | [Manta Dashboard](en/dashboard.md) | [Manta Dashboard](fr/dashboard.md) |
| Install Dashboard | [Install Dashboard](en/dashboard/installation.md) | [Installer Dashboard](fr/dashboard/installation.md) |
| Dashboard concepts | [Dashboard concepts](en/dashboard/concepts.md) | [Les concepts de Dashboard](fr/dashboard/concepts.md) |
| Commerce modes | [Commerce modes](en/dashboard/commerce-modes.md) | [Modes de commerce](fr/dashboard/commerce-modes.md) |
| Customise Dashboard | [Customise Dashboard](en/dashboard/customization.md) | [Personnaliser Dashboard](fr/dashboard/customization.md) |
| Dashboard compatibility | [Dashboard compatibility](en/dashboard/compatibility.md) | [Compatibilité de Dashboard](fr/dashboard/compatibility.md) |
| Quotation | [Quotation](en/quotation.md) | [Quotation](fr/quotation.md) |
| Sales Proposals | [Sales Proposals](en/sales-proposals.md) | [Sales Proposals](fr/sales-proposals.md) |
| Version compatibility | [Version compatibility](en/compatibility.md) | [Compatibilité des versions](fr/compatibility.md) |
| Release notes | [Release notes](en/changelog.md) | [Notes de version](fr/changelog.md) |

## Package contracts

The detailed, editable package references remain with their packages:

- [Core](../packages/core/docs/index.md)
- [Dashboard](../packages/dashboard/docs/index.md)
- [Quotation](../packages/quotation/docs/index.md)
- [Sales Proposals](../packages/sales-proposals/docs/index.md)

These contracts describe exact API parameters, permissions, recovery procedures and integration recipes. The public website also keeps historical npm documentation snapshots and maintained documentation editions under `/releases/`; those archives are version evidence, rather than a second editable copy of these sources.

## Assistant documentation

- [Documentation discovery and reading formats](agents/index.md)
- [Assistant navigation guidance and MCP connection](agents/navigation.md)
- [Published versioned reference index](agents/releases.md)

The language-specific `llms.txt` lists, `llms-full.txt` aggregates, search passages and discovery catalogs are views of these guides and package contracts. They do not require another editable copy of every guide. Public service URLs in the assistant guidance describe the existing website.

## Intended publication direction

Maintain editorial content here in Markdown and maintain package contracts under `packages/<name>/docs/`. A future workflow is intended to take reviewed source on `main`, associate it with package versions, publish npm releases, and produce the website and assistant reading formats from the same content. That workflow, synchronization and deployment automation are not implemented by this documentation import. Until it exists, changes to these files do not automatically update mantajs.com, npm, MCP or LLM indexes.
