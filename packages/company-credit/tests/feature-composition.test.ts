import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import CompanyCreditService from "../src/modules/company-credit/service";

test("a loaded credit module does not consult the historical activation row", async () => {
  const service = { listCompanyCreditSettings: () => { throw Error("No legacy database lookup"); } } as any;
  assert.equal(await CompanyCreditService.prototype.isFeatureEnabled.call(service), true);
});

test("the historical credit setter cannot mutate a row that no longer governs composition", async () => {
  let writes = 0;
  const service = { listCompanyCreditSettings: async () => [], createCompanyCreditSettings: async () => { writes++; }, updateCompanyCreditSettings: async () => { writes++; } } as any;
  await assert.rejects(() => CompanyCreditService.prototype.setFeatureEnabled.call(service, false), /configuration_managed_in_code/);
  assert.equal(writes, 0);
});
