# Manta Core: company commerce with Medusa

[Coordinated Beta features and migration limits](beta-1.md)

Let one person buy for themselves and several businesses, let colleagues share their company's purchases, and let the merchant control who joins. **Manta Core** supplies the company commerce engine; Medusa keeps its catalogue, pricing, payments, stock and order engines. In the complete Manta application, the **storefront** is the customer's website and the **Admin** is the merchant team's workspace.

This documentation describes the coordinated **Core 1.1.0-alpha.3 candidate**, including admission and invitations. The [candidate distribution manifest](release-manifest.json) identifies this prepared edition; it does not confirm npm availability. Earlier packages do not provide these new journeys: use the versioned documentation shipped with the installed package. The guides below assume an already running Manta application with its connected storefront and Admin. They do not depend on a project-creation CLI being available.

## Discover: is this the right foundation?

- **A mixed shop:** Camille places a personal order, then switches to Atelier Rivage to buy for work. Her personal history stays separate.
- **A professional portal:** Camille requests access for Atelier Rivage. The merchant approves the application, which grants Camille an active Buyer membership.
- **A purchasing team:** Camille invites Noa. Noa accepts using their own account, finishes a shared company cart, and the company keeps the order when Camille leaves.

Read [what Core provides and when to adopt it](adoption.md), then [the domain and responsibilities](overview.md). CompanyGroups are commercial audiences, such as resellers or wholesale customers; they do not form a parent/subsidiary permission hierarchy.

## Try: see one complete journey

[Try Manta in five minutes](guides/en/try-manta.md): submit a business application, approve it as the merchant, and open the company workspace. Creating a login precedes company access; approval grants the authenticated applicant an active Buyer membership.

## Understand: choose your question

| Your question | Guide |
| --- | --- |
| Who signs in, who owns the purchases, and who can act? | [People, companies and access](guides/en/understand-manta.md) |
| Should a new business wait for review, enter immediately, or require an invitation? | [Company registration and admission](guides/en/company-access.md) |
| How do colleagues join, sign in, recover access and leave? | [Invitations and membership](guides/en/invite-colleagues.md) |
| What changes in B2C, mixed and B2B-only shops? | [Commerce modes and company purchasing](guides/en/commerce-and-orders.md) |

## Build and operate: precise contracts

- [Confirm a Cart addition once](cart-line-item-intents.md) · [Guide français](guides/fr/cart-line-item-intents.md)

- **Access:** [admission and identity linking](admission.md), [security](security.md), [HTTP routes](api-route-inventory.md).
- **Commerce:** [data model](data.md), [segmentation](segmentation.md), [native contracts](native-api.md), [API](api.md), [use cases](use-cases.md).
- **Integration:** [entry-point map](integration-recipes.md), [extensions](extensions.md), [negotiation engine and its optional business plugins](negotiation/index.md).
- **Admin extensions:** [shared native table filter menu](admin-filter-menu.md).
- **Candidate changes:** [changelog](changelog.md).
- **Existing applications:** [installation reference](installation.md), [compatibility](compatibility.md), [operations](operations.md), [historical release notes](release.md).
- **Automation:** [agent instructions](agents.md), [verification scope](verification.md).

Core defines [Company Admin and Employee roles](guides/en/company-roles.md). Purchasing budgets and the financial approval chain belong to the optional Approvals plugin. Merchant admission review approves company access; it does not approve each purchase.
