# Company purchase approvals

[Coordinated Beta features and migration limits](beta-1.md)

Use Approvals when Employees may prepare purchases but need a Company Admin’s decision beyond their monthly allowance. Core supplies the membership roles. Company Admins remain unlimited; an Employee’s default allowance is zero. Cart and accepted-offer Draft purchases consume one shared monthly budget.

1. [Install and configure notifications](guide.en.md#installation-and-customization).
2. Follow the [English purchase journey](guide.en.md) or [guide français](guide.fr.md).
3. Review the [Admin screens](admin.en.md) and [écrans Admin en français](admin.fr.md).
4. Integrate the [HTTP contract](api.md) and [server extension and data boundaries](contracts.md).
5. Read the [candidate changelog](changelog.md).

An accepted offer is a commercial agreement, not an Order. Actual placement rechecks the current Buyer and exact server amounts before payment. A distinct Company Admin approves or rejects a frozen request. Merchants inspect requests and configure policies; they do not impersonate that decision.

The candidate targets Medusa 2.23.1 and Core 1.1.0-beta.1. Its source, local qualification and public distribution have separate states. A captured notification verifies provider submission, not email inbox delivery. External payment providers and custom storefronts require qualification of their own funding and recovery paths.
