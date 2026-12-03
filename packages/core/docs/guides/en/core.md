# Core overview

Learn how companies, buyers, groups and commerce contexts fit together.

@mantajs/core 1.0.3 · Medusa 2.23.1

## Company, Customer, Buyer

A Company is a purchasing account. A Customer is an individual. A Buyer links a Customer to a Company and determines their access to that company’s resources. A Company Group groups companies for commercial conditions.

## Create a buyer or authorize an account

From a Company’s **Buyers** section, **Create buyer** creates a guest contact without a store account or login. Use **Add existing customers** to authorize an existing registered Customer account. Later Store registration does not automatically claim the guest membership. **Account** displays the native account status when available. See [Buyer contracts](../../api.md#buyer-contact-and-store-account) for the distinction and duplicate-email refusal.

## Personal and company purchases

Personal shopping uses Medusa’s Store APIs. Company shopping starts in a company-scoped Store route. Keep the company context per cart and per browser tab. The server checks membership and carries the attribution into the order.

## Install Core

Start with a working Medusa 2.23.1 application. Run `npm install @mantajs/core@1.0.3`, add this entry to the existing `plugins` array in `medusa-config.ts`, keeping the other entries, then run `npx medusa db:migrate`.

```json
{ "resolve": "@mantajs/core", "options": {} }
```

## References

- [Installation](../../installation.md)
- [Data](../../data.md)
- [Compatibility](../../compatibility.md)
