# Reproducible recipes

[Reference](index.md) · [API](api.md) · [Compatibility](compatibility.md)

These recipes describe expected results for your installation. The [verified baseline](verification.md) retains earlier results and their limits; they do not automatically transfer to a new configuration. Use an isolated application and synthetic data; record versions, archive, configuration, assertions and results. Renew affected evidence after contract or provider changes.

## Prepare the application

Install according to [installation](installation.md). Prepare an EUR region, a channel and a publishable key restricted to it, a published variant with price/stock, a shipping option and a test payment provider. Create Alice, Karim and Bob (native Customers), a merchant User and two Companies A/B with billing/phone. Give A to Alice/Karim and B to Alice; Bob belongs to neither. Obtain tokens through native authentication and keep them in the local environment.

Retain IDs and initial stock quantities. Define expected prices/taxes in fixtures before calling, rather than deriving them from returned totals. No real PSP, email recipient or customer data is needed. Backend, worker, provider and browser startup must use the same isolated scope.

## First Company registration and Store checkout

Node JavaScript example with Alice’s Customer token and a publishable key. Replace environment variables with application resources. `PAYMENT_PROVIDER_ID` must identify the configured test provider; this code must never be used to collect real payment.

```js
const base = process.env.MEDUSA_BACKEND_URL;
const customerToken = process.env.MEDUSA_CUSTOMER_TOKEN;
const key = process.env.MEDUSA_PUBLISHABLE_KEY;
const region = process.env.REGION_ID;
const channel = process.env.SALES_CHANNEL_ID;
const variant = process.env.VARIANT_ID;
const provider = process.env.PAYMENT_PROVIDER_ID;
if ([base, customerToken, key, region, channel, variant, provider].some((v) => !v)) {
  throw new Error("Set the application URL, credentials, resource IDs and test provider");
}
async function store(path, data) {
  const response = await fetch(`${base}${path}`, {
    method: data === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      "x-publishable-api-key": key,
      Authorization: `Bearer ${customerToken}`,
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(payload));
  return payload;
}
const { company } = await store("/store/b2b/me/companies", {
  name: "Example Workshop", currency_code: "eur",
  billing_address: {
    first_name: "Alice", last_name: "Example", address_1: "10 Example Street",
    city: "Lyon", postal_code: "69001", country_code: "fr", phone: "+33000000000",
  },
});
const c = `/store/b2b/companies/${company.id}`;
await store(`${c}/products?region_id=${encodeURIComponent(region)}&sales_channel_id=${encodeURIComponent(channel)}&limit=20&offset=0`);
const { cart } = await store(`${c}/carts`, {
  region_id: region, sales_channel_id: channel,
  email: "receiving@example.test", shipping_address: { phone: "+33000000000" },
});
const p = `${c}/carts/${cart.id}`;
await store(`${p}/line-items`, { variant_id: variant, quantity: 1 });
const { shipping_options } = await store(`${p}/shipping-options`);
if (!shipping_options.length) throw new Error("Prepare an eligible shipping option");
await store(`${p}/shipping-methods`, { option_id: shipping_options[0].id });
await store(`${p}/payment-sessions`, { provider_id: provider });
const { order } = await store(`${p}/complete`, {});
console.log({ company_id: company.id, cart_id: cart.id, order_id: order.id });
```

Then verify `GET C/orders/:order_id`: expected Company, explicit contact, variant/quantity, currency, native price/discount/tax/shipping, reservations and placement actor. This Company registration grants no professional discount. Also verify that a native personal call cannot retrieve this order.

## Acceptance scenarios

| Case | Actions and assertions |
| --- | --- |
| Personal + A + B | Run guest/personal checkout through native Store, then A and B through Company routes. Open two A/B tabs; every Cart/Order retains its attribution, prices and cache. Personal history excludes A/B. |
| Shared cart | Alice creates for A; Karim reads/edits and finalizes. CartContext retains Alice, placement actor = Karim, exactly one Order/reservation and a consistent snapshot. |
| Revocation | Revoke Alice from B through Admin and retain her existing token. B calls are refused; personal and A continue. Karim can take over Alice’s A cart if his own membership remains active. |
| Third party and crossed IDs | Bob and a B member attempt to access A’s address/cart/item/session/Order. Refusal without persisted mutation, including native paths and generic workflow execution. |
| Contact | Create a cart without email and verify session/finalization refusal. Explicitly add email/phone and succeed. A colleague taking over does not replace the email with their session email. |
| Audiences | A Company group targets a native price list/discount rule. Verify catalog, item addition/quantity change, shipping and Order. Remove membership, refresh and check subsequent amounts; past Orders remain fixed. |
| Personal CustomerGroup | Give Alice a personal benefit. It applies to B2C, never implicitly to Company purchases; add a Company discount without affecting B2C. Verify automatic promotions and codes outside the audience. |
| Merchant creation | Run the README with and without Customer; explicit email/phone. No artificial Customer; correct Company/actor/origin and native stock. |
| Draft | Create for A without complete contact, edit items/shipping/promotions through the native cycle. B2B and native conversion are refused while contact/Company/currency is invalid. Complete details, convert one Order and verify reservations; negotiated price is retained. |
| Address book | Create/edit shipping, unique default, foreign-address attempt refused, singleton billing cannot be deleted; two concurrent writes create no duplicate defaults. |
| Admin | Create/edit Company, members/groups, prices/promotions, Draft/Order, then native return/refund. B2C/B2B lists/exports have the correct count and scope. Exercise empty/loading/error states, keyboard and relevant desktop/mobile sizes. |
| Recovery and concurrency | Lost checkout response, retry, two concurrent finalizations, process termination and provider-specific recovery. Verify a single business effect, attribution/payment/stock, event behavior and catch-up. A local lock test does not prove a shared provider. |

Observe refusals both in responses and in the absence of changes to stock, payment, attribution and foreign data. A screenshot does not replace reading native effects.

## Compositions and new cases

The [five-use-case grid](adoption.md) identifies what each composition requires from Core, the application and add-ons. The [integration map](integration-recipes.md) identifies routes/helpers.

`company-shop` targets company accounts at public prices. `reseller-portal` adds private admission and reseller pricing. `retail-reseller` exercises retail/professional purchasing on one backend and native bypass paths. `professional-supplier` composes professional terms and announced plugins. `complete-commerce` covers the chosen complete composition. Each dependency’s contract and version must accompany the receipt; see [compatibility](compatibility.md).

A parent/subsidiary need **requires scoping**, with no implicit support. Define legally distinct accounts, parent access to subsidiary resources, terms inheritance/priority, consolidated or separate orders, revocation and history. Sharing a commercial group does not meet these requirements. Departments, budgets and approvals are also extensions requiring qualification.

## Cleanup

Record created resources and stop test processes. In an entirely disposable application, destroy only its database and storage after retaining redacted evidence. In a retained test database, cancel/clean through native workflows and track reservations/payments; do not directly delete Company or Order to hide failure. Fixtures must not send email or touch real providers.

## Shared cart, private preparation and native packs

With Alice and Karim active A members, Alice creates a cart and Karim reads/edits the same ID through Company routes. Revoke Alice while her session remains open: her next A access fails; Karim remains authorized. Alice remains historical creator; Karim’s finalization records Karim as placement actor. Recovery, lease and server-fingerprint checks are detailed in [extensions](extensions.md): no client metadata proves the current actor, and a cart change during recovery can cause checkout_cart_changed.

To prepare a sale, the merchant uses Core Cart→Draft before Sales Proposals. Choose copy to keep the cart purchasable, transfer for terminal transfer after commit. Repeating the same key retrieves the same draft_order_id only after an intact `ready` result. If the Order exists but the journal is not `ready`, expect HTTP409 refusal with preparation state `needs_recovery` and no automatic finalization; retain hold and journal for authorized reconciliation. The draft is a private native Order with is_draft_order=true; preparation alone creates no negotiation record, publication or email. With Sales Proposals installed, share that existing draft, then request revision and republish. An outdated acceptance is refused; current acceptance and its replay retain the same Order ID. The installed commercial engine owns the complete publication/acceptance contract.

A pack uses native variants and Inventory links, without an invented Core pack field. Prepare two distinct commercial variants selling the same item: unit and pack of 12. Configure native inventory_items links with required_quantity 1 for the unit and 12 for the pack, compatible stock/location/channel and native manage_inventory. Adding quantity 2 of the pack to a cart must consume/reserve 24 units of that inventory item, not 2. Commercial line quantity and inventory-link required_quantity are different quantities. Verify native projection and reservations at finalization rather than manually multiplying prices in Core. Prices, taxes and minimum thresholds remain the sold variant’s native commercial amounts.

Reduce stock below the pack’s requirement and verify native refusal without duplicate reservations. Also test a variant linked to multiple inventory items: each link has its own required_quantity. Bundle components, bills of materials, line splitting and calculated kit pricing are not added by this contract; configure them in a qualified extension if required by the business.

## Prepare a private native draft

![A private Company draft in the native Medusa Admin](images/draft.png)

This screenshot comes from the Medusa 2.23.0 application with the suite installed from its candidate archives, using synthetic Company and Customer data. The native Draft Order page keeps line items, contact, addresses and shipping in the native editing flow. The Sales proposal widget is supplied by the optional Sales Proposals plugin; publishing is a separate action after preparation. The pictured draft still requires a shipping method before it can be shared. A draft remains private until it is made available.

## Cart→Draft refusals and integrity

Create an A cart with an active creator, then test a selected active A `customer_id`, a B Buyer and a revoked creator without selection. Expected: allowed selection retained, third party refused, last case without artificial Customer and with cart contact preserved. Changing the selection with the same key must be refused.

After interruption following Order creation but before `ready`, replay the same operation: expect 409 `needs_recovery`, without completing attribution/placement/promotions/hold through that replay. For an intact `ready`, replay returns the same ID. On a disposable copy, separately corrupt attribution, placement or terminal hold, or remove the v1 server receipt, and verify success refusal. After complete success, modify/delete a promotion through its legitimate native path and verify replay remains allowed. Also verify that an older `ready` without v1 receipt refuses without automatic migration. These recipes are requirements to execute on the final archive; they are not execution receipts.
