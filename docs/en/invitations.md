# Invitations

[English guide](index.md) · [Français](../fr/invitations.md)

Invite a colleague to an existing company and follow the invitation until they join.

## Check the destination

In Company access settings, check that invitations are enabled and confirm the acceptance URL. The creator uses `http://localhost:8000/business-invitation` for the local storefront. For a deployed store, configure `MANTA_INVITATION_ACCEPT_URL` on the backend with the HTTPS address of the acceptance page and restart the backend.

## Send the link

1. As a merchant, open the company in the Dashboard. As a company Admin, select the company and open **Team**. Only company Admins can view or manage invitations in the storefront.
2. Enter the recipient’s sign-in email and send the invitation. Check that it is pending. A colleague invited from **Team** becomes a Member only after accepting.
3. Deliver the private link directly to the intended recipient. Automatic email delivery requires separate configuration. Check the delivery status before sending a second message.

## Join the company

Open the link, then sign in or register with the invited address. Check the company and accept. Select the company workspace and ask the sender to verify that you appear in the team. If another account is signed in, switch accounts before accepting.

## Replace or cancel a link

A company Admin can renew a Member invitation or revoke a pending link. Ask the merchant to renew an Admin invitation. Each renewal replaces the old link. Pausing invitations prevents new links and renewals. Existing links remain valid until expiry or revocation.

[Check membership](buyers.md)
