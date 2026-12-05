# Trust, authorization and refusals

Only merchants manage tariffs. Store clients select an eligible native option, never its price, catalog weight or version pin. Provider ignores buyer fulfillment data and fetches current catalog weights. Trusted `weight_shipping_pin` must be injected server-side and bound to the card. Native service zones and shipping profile filtering still control eligible items/destination.

Direct `publishVersion` callers must acquire the same `weight-shipping-publication:<rate_card_id>` lock as Admin. Without it simultaneous first publications can race currency/tax invariants. No secret or carrier account is stored. Tariff logs can reveal commercial pricing; apply host log access policy. A reusable quote is not an authorization to negotiate a client amount.

See [API](api.md) for entry points and [operations](operations.md) for recovery.
