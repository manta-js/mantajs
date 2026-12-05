# Sales Representative reference

Start with [installation](installation.md), then run the [acceptance recipe](use-cases.md). For integration read [data](data.md), [API](api.md), [extensions](extensions.md) and [security](security.md). For maintenance read [operations](operations.md), [compatibility](compatibility.md) and [release](release.md).

The plugin owns portfolios, direct and group assignments, the exclusive/multiple setting, assignment audits and immutable commercial facts. The Core owns Company, Buyer and purchase contexts. Quotation and Sales Proposals share their negotiation engine and follow-up responsibility. Documents inherit their owning resource's current Company scope.

A current portfolio is the deduplicated union of direct assignments and current members of assigned groups. A direct link and a group link may coexist. Removing one does not remove the other. Empty restricted portfolios return no companies; they never become unrestricted.

The current portfolio determines access even to historical resources. The attribution stored with a committed commercial fact determines who was associated with it at that time. A follow-up assignee is neither necessarily its author nor its historical sales owner.

In multiple mode, history records all associated representatives; an individually selected responsible representative must belong to that attribution. If precisely one person is associated, it can be selected automatically. An unspecified owner remains unspecified when several people are associated. Existing records without reliable historical attribution must not be assigned to the current representative retroactively.
