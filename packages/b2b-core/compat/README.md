# Native Medusa 2.23.1 compatibility

The active patches require exactly `@medusajs/core-flows@2.23.1` and `@medusajs/medusa@2.23.1`. Apply both active `.patch` files once with patch-package in the consumer; root copies are identical. The archived `2.23.0/` and `2.22.5/` sets are historical and must not be applied to 2.23.1.

- Core flows: shipping and quantity pricing still discard the Customer projected by the pricing hook; both pristine files are byte-identical to 2.23.0. Keep these two corrections.
- The 2.23.1 order variant query now includes `product.shipping_profile.id` and the `LinkProductShippingProfile:list:*` cache tag upstream. The former patch hunk is removed.
- Medusa: dismiss-items DELETE still calls the request-return removal workflow instead of receive-return removal. Keep this correction; its pristine file is byte-identical to 2.23.0.
- Draft Order: no restoration patch. The published 2.23.1 Admin assets exist. Its Admin bundle changes NumberInput's default maximum compared to 2.23.0; the Dashboard adapter must be regenerated from that actual bundle.

`native-2.23.1-provenance.json` records official npm URLs, verified SHA512 archive integrity, SHA256 and pristine/patched file hashes. This is archive inspection, not runtime qualification. The existing native behavior tests and integrated Company pricing, unmanaged physical checkout, returns and Admin scenarios must pass on the consumer.

Core/Dashboard vendored 2.22.5 source retains its exact historical provenance; a host dependency upgrade does not reattribute it. Draft adapter provenance is recorded separately when regenerated. Keep the MIT licence.
