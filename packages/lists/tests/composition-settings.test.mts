import test from "node:test";
import assert from "node:assert/strict";
import { listsComposition, listsModuleComposition } from "../src/lib/composition";
import { isSharedConnectionSymbol } from "@medusajs/framework/utils";
import ListsService from "../src/modules/lists/service";
import { getSettings, setSettings } from "../src/lib/settings";

// tsx can expose the CommonJS service through an additional default wrapper.
function serviceConstructor(imported: unknown): typeof ListsService {
  const candidate = typeof imported === "function" ? imported
    : imported !== null && typeof imported === "object" && "default" in imported ? imported.default
    : undefined;
  assert.equal(typeof candidate, "function", "Resolve the actual Lists service constructor before testing validation");
  return candidate as typeof ListsService;
}
const NativeListsService = serviceConstructor(ListsService);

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

test("native Lists service options keep only frozen business composition", () => {
  const privateSymbol = Symbol("native loader infrastructure");
  const database = Object.freeze({ clientUrl: "postgres://private-native-fixture", debug: false });
  const options = Object.freeze({ database, [isSharedConnectionSymbol]: true, [privateSymbol]: "private fixture", personal_enabled: false, templates_enabled: false });
  const service = new NativeListsService({}, options);
  const composition = service.compositionSettings;
  assert.deepEqual(composition, { enabled: true, personal_enabled: false, company_enabled: true, templates_enabled: false });
  assert.equal(Object.isFrozen(composition), true);
  assert.deepEqual(Reflect.ownKeys(composition).sort(), ["company_enabled", "enabled", "personal_enabled", "templates_enabled"]);
  assert.equal(JSON.stringify(composition).includes("private"), false);
  assert.equal(options.database, database);
  assert.equal(options[isSharedConnectionSymbol], true);
  assert.equal(options[privateSymbol], "private fixture");
  assert.deepEqual(listsModuleComposition(), listsComposition());
});

test("native module normalization preserves strict business validation", () => {
  assert.equal(typeof NativeListsService, "function");
  assert.equal(new NativeListsService({}).compositionSettings.enabled, true);
  for (const invalid of [
    { database: {}, personal_enabld: false },
    { database: {}, personal_enabled: "false" },
    { database: {}, company_enabled: 0 },
    { database: {}, enabled: false },
    { database: {}, other: true },
    null, [], "invalid",
  ]) assert.throws(() => new NativeListsService({}, invalid), /Lists options must be an object|Invalid Lists option:/);
  assert.throws(() => listsComposition({ database: {} }), /Invalid Lists option: database/);
});
