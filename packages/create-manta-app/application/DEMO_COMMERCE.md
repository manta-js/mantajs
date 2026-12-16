# Try professional commerce

Use a dedicated local database and the [first order guide](GETTING_STARTED.md). Setup creates synthetic company accounts and native EUR price lists. Keep the credentials and manifests under `apps/backend/.starter/` private.

## Compare prices

Open Northstar Sports and Summit Outdoor with authorised demo buyers. Compare the same variant, currency and quantity in both workspaces. In a fresh demo, Northstar uses the catalogue trade price and Summit starts at 80% of that trade price, rounded to cents. See `demo-pricing-manifest.json` for initial values. Setup preserves merchant edits, so current prices may differ. In mixed mode, personal purchases use native base prices.

## Place a company order

Verify the company and variant in the cart, enter the contact and shipping details, select delivery and use the system test payment. No money changes hands. Compare the final total, including taxes and shipping, with the order in the merchant Dashboard. In mixed mode, confirm that the company purchase stays out of the personal order history.
