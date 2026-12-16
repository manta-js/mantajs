# Merchant Dashboard

[English guide](index.md) · [Français](../fr/administration.md)

Follow an application from the initial request to the first company order.

## Open the merchant administration

Open **http://localhost:9000/app** after creating your application. Follow the private merchant access recorded in `apps/backend/.starter/admin-access.json`: accept the native invitation to set a password for a new account, or sign in normally if that account already exists. This merchant identity is separate from the customer accounts used in the storefront. To resume an interrupted demo setup, correct the configuration and run `npm run setup` again in the same project. Keep the existing database and `.starter` files; demo setup is refused in production.

## Daily checks

[Review new requests and verify billing details](companies-access.md)

[Check pending invitations](invitations.md)

[Verify the company’s prices](catalogue-pricing.md)

[Match orders to their company](orders.md)

## When a control is unavailable

Check that you are in the merchant Dashboard and have the Medusa permissions for the action. Verify the company status and the buyer’s membership separately. After a timeout, reload the record before repeating an action.
