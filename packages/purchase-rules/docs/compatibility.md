# Compatibility and qualification

Candidate `@mantajs/purchase-rules@1.1.0-alpha.3`, Medusa2.23.1, UI4.3.1, Manta Core 1.1.0-alpha.3 candidate with launch `cart.items.update` contract. Core is a peer dependency. Source component tests/type checks are local development evidence only.

Required before release: clean plugin build and archive exports/content; isolated consumer install; fresh/upgrade PostgreSQL migrations; native and Company mutation/checkout bypass controls; revoked Buyer authorization; Admin browser editing/history/error paths; both storefronts, current/negotiated carts and complete composition. These are not claimed by unit tests or old lab screenshots.

Current manifest deliberately marks distribution unpublished and runtime acceptance pending. See [release](release.md).
