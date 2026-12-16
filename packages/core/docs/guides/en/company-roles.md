# Admin and Member

A Buyer links a customer to one company. The same person may be Admin at Atlas and Member at Northstar. Either can prepare a shared cart and place an order. Core alone imposes no approval or spending threshold. Prices, stock and payment checks still apply.

In **Company details**, both roles can read the company name and billing address. An Admin can rename the company and edit billing details. A Member can still manage delivery addresses separately. A company name change leaves past orders and the original application intact.

An Admin manages the team. Only an Admin can view, issue, renew or revoke team invitations. The invited colleague joins as a Member after signing in with the invited address and accepting. Promotion is a separate action. An invitation does not grant merchant access.

The applicant who creates a new company becomes its first Admin. Admission to an existing company normally creates a Member. A merchant can establish the first Admin for a company created without buyers. Keep at least one active Admin when removing or demoting a buyer.

## API

The API and database use `admin` and `member`. The default role is `member`.

Use the current company’s `buyer_capabilities` in the signed-in customer’s company list to show team actions. Check `company.manage` for identity and billing, `invitations.manage` for invitation controls and `members.manage` for role changes. Refresh on company changes. Hide actions when permissions are missing. The server verifies each operation independently. A merchant must renew Admin invitations.
