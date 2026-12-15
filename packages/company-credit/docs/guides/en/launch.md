# Company Credit 1.1.0-alpha.3 — launch candidate

Unpublished candidate. Final archive, dependency graph, native/browser acceptance and npm availability are pending final reseal. Historical receipts do not qualify these bytes.

A Company/currency ledger funds an explicit native cart credit selection. Selection is an estimate; checkout reserves then debits exactly once. Disabling new selections still settles already selected credit.

Register the Medusa plugin and companyCreditExtension from @mantajs/company-credit/workflows in Core options.extensions. Removing an owner of selected marked credit refuses checkout; restore it or remove the selection before uninstall.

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

`npm install --strict-peer-deps @mantajs/company-credit@1.1.0-alpha.3`

[Installation](../../installation.md) · [API](../../api.md) · [Security](../../security.md) · [Compatibility](../../compatibility.md)
