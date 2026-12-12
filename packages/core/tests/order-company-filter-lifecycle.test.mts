import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";

// Run the actual hook and directory paginator. Only the React lifecycle, current
// session/context and HTTP client are supplied at their public boundaries.
// This small hook host is not a browser or a replacement for the real UI recipe.
declare global { var __companyFilterHost: HookHost; }
const bundled = await build({
  entryPoints: [fileURLToPath(new URL("../src/admin/commerce/use-order-company-filter.ts", import.meta.url))],
  bundle: true, write: false, format: "esm", platform: "node",
  plugins: [{ name: "hook-public-boundaries", setup(builder) {
    builder.onResolve({ filter: /^(react|react-router-dom|react-i18next|@medusajs\/dashboard\/hooks)$/ }, args => ({ path: args.path, namespace: "boundary" }));
    builder.onResolve({ filter: /^\.\/company-order-scope$/ }, () => ({ path: "company-scope", namespace: "boundary" }));
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "react" ? "export const useState=value=>globalThis.__companyFilterHost.useState(value);export const useEffect=(effect,deps)=>globalThis.__companyFilterHost.useEffect(effect,deps);"
      : args.path === "react-router-dom" ? "export const useSearchParams=()=>[globalThis.__companyFilterHost.params];"
      : args.path === "react-i18next" ? "export const useTranslation=()=>{const host=globalThis.__companyFilterHost;return {t:key=>host.translate(key)}};"
      : args.path === "company-scope" ? "export const useCompanyOrderScope=()=>globalThis.__companyFilterHost.fixedCompanyId;"
      : "export const usePermissions=()=>{const host=globalThis.__companyFilterHost;return {hasPermission:permission=>host.permissions.includes(permission)}};",
    }));
  } }],
});
const { useOrderCompanyFilter } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString("base64")}`);
stop();

type Effect = { deps: unknown[]; run: () => void | (() => void); cleanup?: () => void };
class HookHost {
  permissions = ["b2b_company:read"];
  params = new URLSearchParams();
  fixedCompanyId: string | undefined;
  language = "en";
  calls: string[] = [];
  writes = 0;
  private state: unknown[] = [];
  private effects: Effect[] = [];
  private pending: { index: number; effect: Effect }[] = [];
  private stateCursor = 0;
  private effectCursor = 0;
  readonly client: { fetch: <T>(path: string) => Promise<T> };
  constructor(fetch: (path: string) => Promise<unknown>) {
    this.client = { fetch: async <T>(path: string) => { this.calls.push(path); return await fetch(path) as T; } };
  }
  translate(key: string) {
    assert.ok(["b2b.orders.company", "b2b.orders.selectedCompany"].includes(key));
    if(key === "b2b.orders.selectedCompany") return this.language === "fr" ? "Entreprise sélectionnée" : "Selected Company";
    return this.language === "fr" ? "Entreprise" : "Company";
  }
  useState(initial: unknown) {
    const index = this.stateCursor++;
    if (!(index in this.state)) this.state[index] = typeof initial === "function" ? initial() : initial;
    return [this.state[index], (value: unknown) => {
      // Record setter attempts even after unmount, so stale-response tests
      // would fail if product cleanup stopped guarding asynchronous updates.
      this.writes++;
      this.state[index] = typeof value === "function" ? value(this.state[index]) : value;
    }];
  }
  useEffect(run: Effect["run"], deps: unknown[]) {
    const index = this.effectCursor++;
    const previous = this.effects[index];
    if (!previous || deps.length !== previous.deps.length || deps.some((value, i) => !Object.is(value, previous.deps[i])))
      this.pending.push({ index, effect: { deps, run } });
  }
  render() {
    globalThis.__companyFilterHost = this;
    this.stateCursor = 0;
    this.effectCursor = 0;
    return useOrderCompanyFilter(this.client);
  }
  commitEffects() {
    for (const { index, effect } of this.pending.splice(0)) {
      this.effects[index]?.cleanup?.();
      const cleanup = effect.run();
      this.effects[index] = { ...effect, cleanup: typeof cleanup === "function" ? cleanup : undefined };
    }
  }
  mount() { const result = this.render(); this.commitEffects(); return result; }
  unmount() { for (const effect of this.effects) effect.cleanup?.(); }
}
const settle = () => new Promise<void>(resolve => setImmediate(resolve));
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

test("Company directory is never requested without permission or inside a fixed Company scope", async () => {
  for (const denied of ["permission", "company"] as const) {
    const host = new HookHost(async () => { throw Error("Forbidden directory request"); });
    if (denied === "permission") host.permissions = [];
    else host.fixedCompanyId = "company_current";
    assert.equal(host.mount(), undefined);
    await settle();
    assert.deepEqual(host.calls, []);
    assert.equal(host.render(), undefined);
    host.unmount();
  }
});
test("Company directory403 disables only the optional filter without throwing", async () => {
  const host = new HookHost(async () => { throw Object.assign(Error("Forbidden"), { status: 403 }); });
  assert.equal(host.mount().key, "company_id");
  await settle();
  assert.doesNotThrow(() => host.render());
  assert.equal(host.render(), undefined);
  assert.equal(host.calls.length, 1);
  host.unmount();
});
test("Company filter includes every directory page and uses the current localized label", async () => {
  const first = Array.from({ length: 100 }, (_, index) => ({ id: `company_${index}`, name: `Company ${index}` }));
  const host = new HookHost(async path => ({ companies: path.includes("offset=0&") ? first : [{ id: "company_100", name: "Later Company" }, { id: "company_101", name: "Last Company" }], count: 102 }));
  host.language = "fr";
  host.mount();
  await settle();
  const filter = host.render();
  assert.equal(filter.label, "Entreprise");
  assert.equal(filter.key, "company_id");
  assert.equal(filter.type, "select");
  assert.equal(filter.searchable, true);
  assert.equal(filter.multiple, false);
  assert.equal(filter.options.length, 102);
  assert.deepEqual(filter.options.at(-1), { value: "company_101", label: "Last Company" });
  assert.deepEqual(host.calls, ["/admin/b2b/companies?limit=100&offset=0&order=name", "/admin/b2b/companies?limit=100&offset=100&order=name"]);
  host.language = "en";
  assert.equal(host.render().label, "Company");
  host.commitEffects();
  assert.equal(host.calls.length, 2);
  host.unmount();
});
test("an old merchant response cannot update an unmounted screen or the next merchant's local filter", async () => {
  const oldResponse = deferred<{ companies: { id: string; name: string }[]; count: number }>();
  const oldHost = new HookHost(() => oldResponse.promise);
  oldHost.mount();
  const writesAtUnmount = oldHost.writes;
  oldHost.unmount();
  const nextResponse = deferred<{ companies: { id: string; name: string }[]; count: number }>();
  const nextHost = new HookHost(() => nextResponse.promise);
  assert.deepEqual(nextHost.mount().options, []);
  oldResponse.resolve({ companies: [{ id: "old_company", name: "Old merchant Company" }], count: 1 });
  await settle();
  assert.equal(oldHost.writes, writesAtUnmount);
  assert.deepEqual(nextHost.render().options, []);
  nextResponse.resolve({ companies: [{ id: "next_company", name: "Next merchant Company" }], count: 1 });
  await settle();
  assert.deepEqual(nextHost.render().options, [{ value: "next_company", label: "Next merchant Company" }]);
  assert.equal(oldHost.calls.length, 1);
  assert.equal(nextHost.calls.length, 1);
  nextHost.unmount();
});
test("revoking Company read permission clears options and ignores the earlier in-flight response", async () => {
  const response = deferred<{ companies: { id: string; name: string }[]; count: number }>();
  const host = new HookHost(() => response.promise);
  host.mount();
  host.permissions = [];
  assert.equal(host.render(), undefined);
  host.commitEffects();
  const writesAfterRevocation = host.writes;
  response.resolve({ companies: [{ id: "no_longer_visible", name: "No longer visible" }], count: 1 });
  await settle();
  assert.equal(host.writes, writesAfterRevocation);
  assert.equal(host.render(), undefined);
  assert.equal(host.calls.length, 1);
  host.unmount();
});

test("an incoming Company filter remains visible and removable without directory rights",async()=>{
 const host=new HookHost(async()=>{throw Error("No directory request is permitted")});host.permissions=[];host.params.set("company_id","restricted_company")
 const active=host.mount();assert.equal(active.key,"company_id");assert.deepEqual(active.options,[{value:"restricted_company",label:"Selected Company"}]);await settle();assert.equal(host.calls.length,0)
 host.params.delete("company_id");assert.equal(host.render(),undefined);host.unmount()
})
test("a failing directory cannot turn an incoming Company filter into a hidden predicate",async()=>{
 const host=new HookHost(async()=>{throw Error("Directory unavailable")});host.params.set("company_id","selected_company");host.language="fr";host.mount();await settle()
 assert.deepEqual(host.render().options,[{value:"selected_company",label:"Entreprise sélectionnée"}]);host.params.delete("company_id");assert.equal(host.render(),undefined);host.unmount()
})
test("revoked directory rights cannot reuse previously loaded names for an active URL filter",async()=>{
 const host=new HookHost(async()=>({companies:[{id:"selected",name:"Old directory label"},{id:"other",name:"Other company"}],count:2}));host.mount();await settle();host.params.set("company_id","selected");host.permissions=[]
 assert.deepEqual(host.render().options,[{value:"selected",label:"Selected Company"}],"only a removable generic selection remains before effects run");host.commitEffects();host.unmount()
})
