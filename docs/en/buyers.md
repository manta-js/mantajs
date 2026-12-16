# Buyers

[English guide](index.md) · [Français](../fr/buyers.md)

Give one customer access to the right company and check what changes when they switch workspaces.

## A company and its members

A Company is a business account with its own currency, addresses, commercial groups and purchasing history. A Customer is a login identity. A Buyer is that Customer’s membership in one Company. Selecting a company changes the purchasing context; it does not merge personal and professional orders.

Both **Admin** and **Member** can view the team, share a cart, place orders at company prices and view company orders. Each membership has its own role. The API uses `admin` for Admin and `member` for Member. Neither role grants access to the merchant Dashboard.

As a company Admin, open **Team**. Invite a colleague by email. After they accept, choose **Make Admin** beside their name to let them manage the team. Choose **Make Member** to withdraw those rights. Before removing or demoting the last active Admin, promote another member.

## Add access to an existing company

Open **Companies** and select the existing company. Confirm its legal name and billing address, then invite the buyer using the email they will use to sign in.

Selecting an existing customer or entering an email starts an invitation. The recipient must accept it. For a company created without buyers, the first merchant invitation reserves Admin access by default. While that invitation is valid, subsequent invitations default to Member.

## Buy for two companies

1. Sign in with an account attached to both companies. Select the first company and add a variant to its cart.
2. Switch to the second company. If you are Admin in the first and Member in the second, open **Team** and check that you can see members but cannot invite anyone. Check prices, addresses and orders. Each company keeps its own cart.
3. In mixed mode, switch to your personal account to see your own purchases. If a company is missing, ask the merchant to check its status and your membership.

## Suspend or revoke access

Revoke the company membership in the Admin to remove one person’s access to that company. Suspend the company to block its buyers’ company Store access together. Both controls keep the purchasing history. The person’s native customer account and other company memberships remain separate.

Revocation permanently closes the link. Removing a buyer also cancels their pending invitations for this company. To restore access, issue a new invitation. A returning Member keeps that role until explicitly promoted.

## Add a colleague

[Send an invitation](invitations.md)
