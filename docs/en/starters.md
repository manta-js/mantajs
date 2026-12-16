# Manta and Forge storefronts

[English guide](index.md) · [Français](../fr/starters.md)

Choose a ready-to-use storefront and connect it to your Manta backend.

## Two designs, one suite

Choose Manta for a fashion storefront or Forge for an industrial storefront. Both use the same Manta backend capabilities. You may also create the backend and merchant Admin without a storefront.

```bash
npx create-manta-app
```

The command uses the default version on npm. For a local beta 2 candidate, follow the [CLI archive instructions](../../packages/create-manta-app/README.md).

Choose the storefront in the interactive assistant. See the [installation questions](start.md#questions).

## Choose the purchasing audience

The suite supports private B2B and mixed B2B/B2C applications. Professional purchases use an active company context; personal purchases keep their own cart. A standalone starter may also run against native Medusa for retail commerce. Declare the same mode in the backend `commerce.mode` and in the storefront `manta` key of `next.config.ts`: `mixed` or `b2b_only`. Neither is read from the database or environment.

<a id="connection"></a>
## Configure the common connection

The creator connects your storefront automatically. For a separate clone, copy `.env.example` to `.env.local` if needed. Replace the sample values with identifiers from your backend.

.env.local in the cloned storefront

```dotenv
MEDUSA_BACKEND_URL=http://localhost:9000
NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY=pk_your_medusa_publishable_key
MEDUSA_REGION_ID=reg_your_region
MEDUSA_SALES_CHANNEL_ID=sc_your_sales_channel
MANTA_COOKIE_SECRET=replace-with-a-locally-generated-secret
MANTA_COOKIE_SECURE=false
```

Generate the cookie secret locally

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Copy the generated random value into `MANTA_COOKIE_SECRET`; it must contain at least 32 characters. This server secret signs storefront sessions and is required even in retail-only mode. Do not put it in a `NEXT_PUBLIC_` variable. Use a publishable Store key for `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY`, never an Admin key. Keep `.env.local` out of Git and public logs.

In `next.config.ts`, keep the `manta` key inside the options passed to `withManta`. For example, use `manta: { commerce: { mode: "mixed" }, plugins: [] }`. Match the backend mode (`mixed` or `b2b_only`) and rebuild. Without this key the starter serves native retail.

Restart after changing environment variables. Use the same storefront origin for Store and authentication CORS and for the invitation acceptance page.

## Connect real products, prices and stock

The backend owns products, variants, prices, sales channels, inventory and shipping. The starter displays the calculated contextual price returned by that backend. It does not invent a zero price when a variant has no usable calculated price. [Company price lists and promotions](catalogue-pricing.md) remain backend configuration.

- Check product publication and its assignment to the selected sales channel. The publishable key must allow that same channel.
- Check the region, its currency and a price for every variant you intend to sell. Select a company before checking its company-specific price.
- For inventory-managed variants, check available quantities, the inventory locations serving the channel and the backend’s backorder policy. A visible product does not prove that the requested quantity can be ordered.
- Configure a shipping option applicable to the destination and products. Review delivery and totals in the cart before confirming.

Changing from Manta to Forge changes the presentation, not your data. A cloned Forge shop connected to a Manta apparel seed displays that backend’s apparel products. Prepare an industrial catalogue in the backend if that is the experience you want. Neither standalone starter bundles a backend seed or database export.

<a id="errors"></a>
## Diagnose the connection before retrying an order

| Symptom | Check and recovery |
| --- | --- |
| Missing configuration or invalid cookie secret | Check `.env.local`, required Medusa identifiers and a secret of at least 32 characters. Restart the storefront. |
| Backend unreachable | Verify the backend process and `MEDUSA_BACKEND_URL` from the storefront server, not just from your browser. |
| Catalogue empty or price unavailable | Check publication, key/channel association, region, currency and contextual variant prices. Do not replace missing backend data with frontend demo values. |
| Company workspace denied | Check the frontend mode, backend Manta integration, authenticated customer, active Company and active Buyer membership. Recheck admission or invitation acceptance. |
| No shipping method available | Check destination, shipping profile, service zone and channel/location configuration in the backend. |
| Cart changed or checkout response lost | Refresh delivery/totals and recent orders first. An interrupted response does not prove that the order failed. Do not immediately create a duplicate order. |

<a id="production"></a>
## Prepare the storefront for deployment

Use Node.js 24.x for build and runtime. In each standalone repository, the provided checks and production commands are:

```bash
npm test
npm run typecheck
npm run lint
npm run build
PORT=8000 npm start
```

For HTTPS, set `MANTA_COOKIE_SECURE=true` and set `MANTA_PUBLIC_ORIGIN` to the actual public HTTPS storefront origin on the server. Configure backend allowed origins and email delivery for password recovery and invitations. Secrets and database access remain on the server.

The sample checkout uses `pp_system_default` for tests. Configure and verify your payment integration before accepting real payments.
