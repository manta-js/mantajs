import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";

// Exercise the form's public selection/save boundary. The Core generator and
// browser recipe cover the actual native variant table and server pagination.
function mount(failId?: string) {
  const file = new URL("../src/admin/components/item-form.tsx", import.meta.url);
  const nativeRequire = createRequire(file);
  const exports: Record<string, any> = {};
  const state: any[] = [];
  let cursor = 0;
  const calls: { path: string; body: any }[] = [];
  const changes: boolean[] = [];
  let refreshed = 0;
  const compound = (name: string) => Object.assign(() => null, Object.fromEntries(["Content", "Header", "Title", "Description", "Body", "Footer"].map(part => [part, `${name}.${part}`])));
  const jsx = (type: any, props: any) => ({ type, props });
  vm.runInNewContext(ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, { exports, require(id: string) {
    if (id === "react") return {
      useState(value: any) { const i = cursor++; if (!(i in state)) state[i] = value; return [state[i], (value: any) => { state[i] = typeof value === "function" ? value(state[i]) : value; }]; },
      useEffect() {},
    };
    if (id === "react/jsx-runtime") return { jsx, jsxs: jsx };
    if (id === "../i18n") return { label: (s: string) => s, useListsLocale() {} };
    if (id === "@mantajs/core/admin-product-select") return { NativeProductSelectTable: "NativeProductSelectTable" };
    if (id === "@medusajs/ui") return { Button: "Button", Drawer: compound("Drawer"), FocusModal: compound("FocusModal"), Text: "Text" };
    if (id === "@medusajs/dashboard/components") return { Form: compound("Form") };
    if (id === "react-hook-form") return { useForm: () => ({ reset() {} }) };
    if (id === "../lib/client") return { message: (error: Error) => error.message, api: async (path: string, _method: string, body: any) => { if (body.variant_id === failId) throw Error("Save failed"); calls.push({ path, body }); } };
    if (id === "./error-state") return { ErrorState: "ErrorState" };
    return nativeRequire(id);
  } });
  const render = () => { cursor = 0; return exports.ItemForm({ listId: "template1", existingVariantIds: ["existing"], open: true, onOpenChange: (open: boolean) => changes.push(open), onSaved: () => { refreshed++; } }); };
  const nodes = (tree: any): any[] => !tree || typeof tree !== "object" ? [] : [tree, ...Object.values(tree.props ?? {}).flatMap(value => Array.isArray(value) ? value : [value]).flatMap(nodes)];
  const find = (type: string) => nodes(render()).find(node => node.type === type);
  const save = () => nodes(render()).find(node => node.type === "Button" && node.props.children === "Add product").props.onClick();
  return { find, save, calls, changes, refreshed: () => refreshed };
}

test("template item selection uses the Core native picker and saves each newly selected variant once", async () => {
  const form = mount();
  const picker = form.find("NativeProductSelectTable");
  assert.ok(picker);
  assert.deepEqual(Array.from(picker.props.disabledIds), ["existing"]);
  picker.props.onSelectionChange(["variant2", "variant3"]);
  await form.save();
  assert.deepEqual(form.calls.map(call => ({ path: call.path, body: { ...call.body } })), [
    { path: "/admin/lists/template1/items", body: { variant_id: "variant2", quantity: 1 } },
    { path: "/admin/lists/template1/items", body: { variant_id: "variant3", quantity: 1 } },
  ]);
  assert.equal(form.refreshed(), 1);
  assert.deepEqual(form.changes, [false]);
});

test("a partial add refreshes saved items and keeps only unsaved selections available to retry", async () => {
  const form = mount("variant3");
  form.find("NativeProductSelectTable").props.onSelectionChange(["variant2", "variant3"]);
  await form.save();
  assert.equal(form.calls.length, 1);
  assert.equal(form.refreshed(), 1);
  assert.deepEqual(form.changes, []);
  assert.deepEqual(Array.from(form.find("NativeProductSelectTable").props.selectedIds), ["variant3"]);
  assert.equal(form.find("ErrorState").props.error, "Save failed");
});
