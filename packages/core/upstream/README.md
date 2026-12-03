# Upstream sources and licenses

Core's embedded commerce UI derives from MIT-licensed Medusa 2.23.1 sources.

- [Medusa MIT license](LICENSE), also retained beside the embedded components in [src/admin/commerce/LICENSE](../src/admin/commerce/LICENSE).
- [Draft Order adapter](draft-order-2.23.1.json): native input bundle, staged space adapter and Company-specific additions.
- [Commerce source inventory](commerce-screens-2.23.1.json): Dashboard source graph and generated Core screens. The transformations are implemented in `scripts/build-core-commerce.mjs` and `scripts/native-draft-edit-initiation.mjs` at the repository root.

The JSON records provide source and output hashes for reproducible builds and alignment checks. Historical build records remain in Git history; the records here describe the current embedded files.
