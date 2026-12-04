# Entry point for an integration agent

[Choose a path](integration-recipes.md) · [Adoption](adoption.md) · [Shared reference](index.md)

Start with [the integration map](integration-recipes.md). It maps the need/actor/Company/commercial policy to routes, public imports and examples. This guide adds no parallel contract to [API](api.md), [extensions](extensions.md) and [security](security.md).

1. Describe the requested outcome, authenticated actor, personal or Company context and public/private policy. Classify the need: Core, application, add-on or required extension. Do not invent roles, Company purchasing budgets or inherited permissions.
2. Verify the received archive and its hash, then follow [installation](installation.md): exact versions, migrations and startup. The [historical baseline](verification.md) does not replace qualification of a new composition.
3. Choose one starting entry in [the map](integration-recipes.md): Store registration, Admin preparation, personal purchase, Company checkout, merchant creation or privileged backend. Starter names/flags are not Core options.
4. Run the corresponding example with application resources and compile public imports from the installed package. Read exact schemas before adding a field; do not infer an endpoint from its name.
5. Verify the persisted result and refusals: third party, other Company, revocation with an existing token, competing native paths. Check explicit contact, attribution and placement actor; scope before pagination/count and preserve native compensations.

Contact is not Customer, CompanyGroup is not a permission and sales channel is not authorization. Privileged helpers require an already authorized caller; a client-supplied identifier proves nothing. Do not collect every ID to build a paginated list. Pitfalls and the minimum sequence are detailed in [the map](integration-recipes.md).

No B2B MCP, monorepo checkout or conversation history is required. Record any additional help needed as a documentation defect, along with versions, configuration and checks actually executed. A file check is not integration evidence; real providers and excluded profiles remain visible in [compatibility](compatibility.md).
