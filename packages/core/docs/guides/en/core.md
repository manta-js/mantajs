# Core overview

[Discover Manta Core](../../index.md), [try company access in five minutes](try-manta.md), then [understand people and companies](understand-manta.md).

These guides describe the **unreleased Core 1.1.0 candidate** for Medusa 2.23.1. Historical npm1.0.5 installation instructions do not provide the new admission and invitation journeys.

## Company, Customer, Buyer

A Company is a purchasing account. A native Customer is a person. A Buyer links one Customer to one Company; membership and Company must be active. One person can represent several companies. CompanyGroups define commercial audiences, without inherited access.

## Create a contact or grant access

In a Company's Buyers section, Create buyer creates a guest Customer contact without a login. Add existing customers grants membership to an existing Customer. Neither action creates a password or sends an invitation by itself.

Normal registration does not automatically claim a guest identity. The [invited identity claim](../../admission.md) supports the unambiguous single guest Customer through native email/password authentication. The recipient then signs in and explicitly accepts; claim alone creates no Buyer.

## Personal and company purchases

The application offers personal shopping in mixed mode and company shopping through company-scoped APIs. Core checks current membership and preserves attribution. B2B-only enforces its separate public-shopping policy. See [commerce modes](commerce-and-orders.md).

For technical setup of existing applications, use the separate [installation reference](../../installation.md) and [compatibility](../../compatibility.md).
