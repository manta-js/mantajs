# Storefront

Run `npm run dev` from the [project root](../../README.md). Open the storefront URL shown in the terminal. The [first shop guide](../../GETTING_STARTED.md) explains how to set up a merchant account and place a test order.

## Try a company purchase

Sign in with a buyer account and select a company. Check its prices, add a product to the company cart and place an order. In mixed mode, switch back to your personal account to see a separate cart.

Company admins can invite teammates. Members can order for the company. To accept an invitation, open the email link and sign in or register with the invited address.

## Customize the storefront

Start with `src/components/storefront.tsx` for the catalogue and `src/app/globals.css` for styles. Keep the commerce mode in `next.config.ts` aligned with the backend. Rebuild after changing it.

## License

[MIT](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md).
