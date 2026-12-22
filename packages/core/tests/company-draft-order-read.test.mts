import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
const file = new URL("../src/api/admin/b2b/orders/[id]/route.ts", import.meta.url);
const source = await readFile(file, "utf8");
const require = createRequire(file);

async function read({ draft = true, linked = true, binding = true, optional = true } = {}) {
  const inputs: any[] = [], lookups: any[] = [];
  const requested = ["id", "email"];
  const context = { company_id: "company_A", snapshot: { company: { name: "Atelier Rivage" } } };
  const scope = {
    hasRegistration: (key: string) => key === "b2b_draft_owner" && optional,
    resolve(key: string) {
      if (key === "b2b_core") return { listOrderContexts: async () => binding ? [context] : [] };
      if (key === "__pg_connection__")return {raw:async()=>({rows:linked&&optional?[{owner:"owner",reference:"proposal_A"}]:[]})}
      if (key === "b2b_draft_owner")return {id:"owner",management:async(_:unknown,draft:string,company:string)=>{
        assert.equal(company,"company_A")
        lookups.push(draft)
        return linked ? {sharing_enabled:true,bound:true,locked:false,path:"/b2b/sales-proposals/proposal_A"} : {sharing_enabled:true}
      }}
      throw Error("Unexpected read boundary " + key);
    },
  };
  const exports: any = {};
  vm.runInContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, vm.createContext({ exports, require(id: string) {
    if (id === "@medusajs/medusa/core-flows") return { getOrderDetailWorkflow: (container: any) => ({ run: async ({ input }: any) => {
      assert.equal(container, scope); inputs.push(input);
      // Respect the actual native workflow's requested projection. This catches
      // a DTO fix that forgets its discriminator when SDK fields are explicit.
      const native: any = { id: "draft_A", email: "alex@example.test", is_draft_order: draft };
      return { result: Object.fromEntries(input.fields.map((field: string) => [field, native[field]])) };
    } }) };
    if (id.startsWith("@medusajs/medusa/api/admin/orders/")) return { POST() { throw Error("Read cannot mutate"); } };
    return require(id);
  } }));
  const response = await exports.GET({ scope, params: { id: "draft_A" }, queryConfig: { fields: requested }, validatedQuery: {} }, { json: (body: any) => body });
  assert.deepEqual(requested, ["id", "email"], "do not mutate the caller's validated field list");
  return { response, inputs, lookups };
}
test("the Orders endpoint actually used by native Draft detail returns its authoritative management context", async () => {
  const { response, inputs, lookups } = await read();
  assert.deepEqual(Array.from(inputs[0].fields), ["id", "email", "is_draft_order"]);
  assert.equal(response.order.is_draft_order, true);
  assert.deepEqual(response.order.draft_management, { sharing_enabled: true, bound: true, locked: false, path: "/b2b/sales-proposals/proposal_A" });
  assert.deepEqual(response.order.company, { id: "company_A", name: "Atelier Rivage" });
  assert.equal(lookups.length, 1);
  assert.equal(lookups[0], "draft_A");
});
test("native unbound Drafts and absent optional management preserve their normal actions", async () => {
  for (const options of [{ linked: false }, { optional: false }]) {
    const { response } = await read(options);
    assert.equal(response.order.is_draft_order, true);
    assert.deepEqual(response.order.draft_management, options.optional === false ? undefined : { sharing_enabled: true });
  }
});
test("final Company orders keep their existing identity without consulting Draft ownership", async () => {
  const { response, lookups } = await read({ draft: false });
  assert.equal(response.order.is_draft_order, false);
  assert.ok(!Object.hasOwn(response.order, "draft_management"));
  assert.deepEqual(response.order.company, { id: "company_A", name: "Atelier Rivage" });
  assert.deepEqual(lookups, []);
});
test("a missing Company binding cannot turn into an identity-free B2B detail", async () => {
  await assert.rejects(read({ binding: false }), (error: any) => error.type === "not_found");
});
