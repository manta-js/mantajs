import test from "node:test";
import assert from "node:assert/strict";
import { listsComposition } from "../src/lib/composition";
import { getSettings, setSettings } from "../src/lib/settings";

test("Lists reads immutable module composition without consulting legacy settings", async () => {
  const compositionSettings = Object.freeze({ enabled: true, personal_enabled: false, company_enabled: true, templates_enabled: false });
  const scope = { resolve: () => ({ compositionSettings, listListsSettings: async () => { throw new Error("Legacy database settings must not decide composition"); } }) } as any;
  assert.deepEqual(await getSettings(scope), { id: "lists_settings", ...compositionSettings });
});

test("Lists cannot change composition through its historical setter", async () => {
  let writes = 0;
  const scope = { resolve: () => ({ listListsSettings: async () => [], createListsSettings: async () => { writes++; }, updateListsSettings: async () => { writes++; } }) } as any;
  await assert.rejects(() => setSettings(scope, { enabled: false }), /configuration_managed_in_code/);
  assert.equal(writes, 0);
});


test("Lists module options are validated, defaulted and frozen per instance", () => {
  const a = listsComposition({ personal_enabled: false });
  const b = listsComposition({ company_enabled: false });
  assert.equal(a.enabled, true);
  assert.equal(a.personal_enabled, false);
  assert.equal(a.company_enabled, true);
  assert.equal(b.personal_enabled, true);
  assert.equal(b.company_enabled, false);
  assert.equal(Object.isFrozen(a), true);
  for (const invalid of [{ enabled: false }, { personal_enabled: "false" }, { other: true }, null, []])
    assert.throws(() => listsComposition(invalid));
});
