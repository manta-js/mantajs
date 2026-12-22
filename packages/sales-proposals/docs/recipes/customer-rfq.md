# Buyer quote request

Start with a buyer cart. Request a quote and check that another company cannot see it.

Use a disposable backend with all five Sales Desk options enabled. These commands create orders and change membership. Use test accounts, a local mail sink and a private working directory. Supply `BACKEND_URL`, `ADMIN_TOKEN`, `CUSTOMER_TOKEN`, `OTHER_CUSTOMER_TOKEN` and `PUBLISHABLE_KEY` through the environment.

Create `config.json` with the IDs and contact details listed in the [Config interface](negotiation.mts). The buyer must have access to the selected company. Use a second buyer outside that company for the isolation check.

After building the plugin, run with Node 24 from this directory. Use a fresh state file per run.

```sh
node negotiation.mjs rfq prepare config.json state.json
node negotiation.mjs rfq init config.json state.json
node negotiation.mjs rfq negotiate config.json state.json
node negotiation.mjs rfq confirm config.json state.json
```

Check that confirmation reuses the draft ID and that replaying it returns the same order. The optional `revocation` step removes the test buyer’s membership and attempts to restore it through an invitation. If restoration fails, keep the state file and restore access before retrying.
