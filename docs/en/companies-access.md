# Companies and access

[English guide](index.md) · [Français](../fr/companies-access.md)

Choose how a company joins, review requests and keep the company record up to date.

## Manage the company after onboarding

In **Companies**, create or edit the company’s identity and currency. Suspend it to block its buyers’ company Store access while keeping its history; restoration and each membership’s active status are separate controls.

Open **Buyers** to check access. An authorised merchant can invite a customer, change an active buyer’s role or remove their membership.

Maintain the company address book: edit the single billing address; add, edit or soft-delete shipping addresses and choose the default shipping address. The billing address cannot be deleted through these address controls. Transaction addresses keep their historical values.

Use **Company groups** to maintain commercial audiences for price lists and promotions. Groups do not share members, orders or inherited permissions between companies.

## Choose how new companies join

Open Company access settings (`/app/settings/company-access`) to choose company registration and invitation policies. Registration controls new intake; it is separate from the storefront commerce mode.

| Registration mode | Customer experience |
| --- | --- |
| Review (default) | When approval creates a company, the applicant becomes its Admin. When the merchant links the applicant to an existing company, a new membership starts as Member. Neither case requires an invitation. |
| Immediate | A valid application creates a new company and billing address. The applicant becomes its first Admin immediately. |
| Invitation-only | Public registration is closed. The merchant can create a company and invite contacts. A company Admin can invite colleagues from **Team**. |

Changing modes affects new intake. It does not approve existing pending requests or remove existing company members. Immediate registration never joins an existing company automatically by matching its name, VAT number or email.

[Configure the invitation link](invitations.md)

## The professional application form

Open `/business-access` on your storefront. If you have a customer account, sign in first at `/login`. Otherwise, the professional form collects login identity and company application together. In mixed mode, personal registration at `/register` is separate and does not request Company access.

Manta collects the person’s login/contact details and the company’s legal and billing details in the same journey. The application supplies currency from its region configuration. A pending submission creates no active company membership.

## Review a professional application

1. Open **Access requests** in the Admin and select the request. Check the legal identity, contact and billing details.
2. Approve to create the Company, or explicitly select an existing active Company after checking its legal identity. Approval activates the request’s recorded authenticated Customer as an active Buyer in the same transaction.
3. Ask the applicant to refresh their own company workspace after approval. No first-contact invitation is created or emailed. Invitation issuance can remain paused while you review existing admission requests.
4. To refuse, reject with a reason. The customer can read that reason and submit a corrected request.

Approval activates the applicant directly. Joining an existing company requires an explicit merchant choice after checking the applicant’s identity. A matching name, VAT number or email alone is insufficient.

## Before changing company currency

Review open carts before changing the company currency. An existing cart keeps its currency; Manta refuses company operations when that currency no longer matches the company. Changing the company does not convert an open cart or rewrite an order.

Configure a region and prices compatible with the new currency. Finish or resolve the old carts first; then start a new cart in the correct company context. Ask your integrator to diagnose an incompatible cart rather than copying its values into a finalised order.

## Create a commercial group

A group is a selection of companies for commercial targeting. For example, the Resellers group can be the audience of a price list. It does not merge companies, share order history or create a parent/subsidiary relationship.

1. Open Company groups in the administration and create a named group.
2. Open the group and choose Add companies; search for the intended companies and save the selection.
3. Check the members shown on the group detail before targeting it with a price list or promotion.
4. Remove a company from the group when it no longer belongs to this audience. Its customer access and orders remain separate.

[Check company prices](catalogue-pricing.md)

## Build the team

[Manage buyers](buyers.md)
