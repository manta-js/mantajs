# Follow your companies and orders

Display label: **Account Manager**. Technical package, capability and API identifiers remain `sales-representative` / `sales_representative`.

Sales Representative connects an existing merchant Admin user to a Company so the team can follow responsibility for accounts and orders. It creates no separate sales login and no restricted view of the Admin.

Open a Company's detail page in the Admin. In **Sales representative**, select an existing merchant user and save. Company update permission is required. One Company has at most one current representative; clear the selection to leave it unassigned.

Use **My companies** in the Company list to see your current assignments. Use **My orders** in the order list to see orders whose responsibility was recorded for you. Search, ordinary filters and pagination continue to apply. Clearing the tracking filter restores the normal list under your native permissions.

When Alice is responsible for a Company and Bob places its order, Alice remains the responsible representative and Bob remains the person who acted. Assigning the Company to Camille afterward does not rewrite that order. Orders without captured responsibility remain unassigned; today's account assignment is not used to invent historical ownership.

Commercial acceptance alone does not create an order responsibility in My orders. It appears after actual order placement. Retrying the same retained placement preserves its responsibility without duplicating the fact. A new validation may replace a preparation that has not been committed; committed responsibility remains immutable.

This first version supplies tracking, not employee restrictions, commissions, quotas or a CRM. Native merchant permissions still govern access. There is no customer-facing representative portal in the starters.

Install and migrate the candidate through the [installation instructions](../../README.md), then read the [API and attribution lifecycle](../index.md). Source preparation and the focused native installation receipt do not replace qualification of the final assembled suite and Admin.
