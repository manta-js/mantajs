# Merchant sales proposal

Start with a company draft. Publish it for the buyer and verify that the same order ID survives confirmation.

Use a disposable backend with all five Sales Desk options enabled. These commands create orders and change membership. Use test accounts, a local mail sink and a private working directory. Supply `BACKEND_URL`, `ADMIN_TOKEN`, `CUSTOMER_TOKEN`, `OTHER_CUSTOMER_TOKEN` and `PUBLISHABLE_KEY` through the environment.

Create `config.json` with the IDs and contact details listed in the [Config interface](negotiation.mts). The buyer must have access to the selected company. Use a second buyer outside that company for the isolation check.

After building the plugin, run with Node 24 from this directory. Use a fresh state file per run.

```sh
node negotiation.mjs sales prepare config.json state.json
node negotiation.mjs sales init config.json state.json
node negotiation.mjs sales negotiate config.json state.json
node negotiation.mjs sales confirm config.json state.json
```

Check that confirmation reuses the draft ID and that replaying it returns the same order. The optional `revocation` step removes the test buyer’s membership and attempts to restore it through an invitation. If restoration fails, keep the state file and restore access before retrying.
