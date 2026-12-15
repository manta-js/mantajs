# Purchase Rules 1.1.0-alpha.3 — launch candidate

Unpublished candidate. Final archive, dependency graph, native/browser acceptance and npm availability are pending final reseal. Historical receipts do not qualify these bytes.

Quantity lot is checked independently per variant, without rounding or mixing variants; minimum Company cart merchandise amount excludes tax/shipping and credits. Applicable audience lists resolve to the smallest explicit value.

Purchase registers itself through its workflow loader; add its Medusa plugin once. Settings remain in the plugin.

Use Medusa2.23.1, Node24.14.1 and npm11.21.3. On an existing host, merge the three dependency policies below into the installation-root package.json, preserve other deliberate policies, regenerate the lock with strict peers and run production and full audits separately. Leaf package overrides do not affect the host. A zero production audit only describes its exact lock and audit date, not future advisories or the development graph.

```json
{
  "overrides": {
    "@medusajs/cloud": {
      "dompurify": "3.5.0"
    },
    "@rushstack/node-core-library": {
      "ajv": "8.20.0"
    },
    "glob@14.0.2": "14.0.6"
  }
}
```

After registry confirmation only, use the matching npm version. No website tarball installation is offered.

`npm install --strict-peer-deps @mantajs/purchase-rules@1.1.0-alpha.3`

[Installation](../../installation.md) · [API](../../api.md) · [Security](../../security.md) · [Compatibility](../../compatibility.md)

Major upgrade: old product rules become inherited lots applied separately to each variant. A lot of 2 permits 2/4/6; it is never a bundle. Order amount thresholds are unchanged. [Migration from 1.x](../../migration-2.md).
