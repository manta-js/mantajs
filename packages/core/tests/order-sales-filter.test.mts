import assert from "node:assert/strict";
import { test } from "node:test";
import { build, stop } from "esbuild";
import { fileURLToPath } from "node:url";
declare global { var __orderSalesHost: any; }
const built = await build({stdin:{contents:`export {useOrderSalesContext,orderSalesFilter} from ${JSON.stringify(fileURLToPath(new URL("../src/admin/commerce/use-order-sales-filter.ts",import.meta.url)))};`,loader:"ts",resolveDir:fileURLToPath(new URL("../src/admin/commerce",import.meta.url))},bundle:true,write:false,format:"esm",platform:"node",plugins:[{name:"native-react-ports",setup(builder){
  builder.onResolve({filter:/^@medusajs\/dashboard\/hooks$/},()=>({path:"hooks",namespace:"permissions"}));
  builder.onLoad({filter:/.*/,namespace:"permissions"},()=>({loader:"js",contents:`export const usePermissions=()=>({hasPermission:p=>p==="store:read"&&globalThis.__mayReadStore!==false});`}));
  builder.onResolve({filter:/^@tanstack\/react-query$/},()=>({path:"query",namespace:"settings"}));
  builder.onLoad({filter:/.*/,namespace:"settings"},()=>({loader:"js",contents:`export const useQuery=({queryKey,enabled})=>({enabled:globalThis.__settingsQueryEnabled=enabled,isPending:globalThis.__loadingCommerce===true,data:queryKey.join("/") === "b2b-commerce-settings/detail" ? globalThis.__commerceSettings : undefined});`}));
  builder.onResolve({filter:/^(react|react-i18next)$/},args=>({path:args.path,namespace:"port"}));
  builder.onResolve({filter:/^\.\/api$/},()=>({path:"api",namespace:"settings-api"}));
  builder.onLoad({filter:/.*/,namespace:"settings-api"},()=>({loader:"js",contents:"export const api=async()=>({});"}));
  builder.onResolve({filter:/company-order-scope$/},()=>({path:"company",namespace:"port"}));
  builder.onLoad({filter:/.*/,namespace:"port"},args=>({loader:"js",contents:args.path==="react"?'export const useState=v=>globalThis.__orderSalesHost.useState(v);export const useEffect=(f,d)=>globalThis.__orderSalesHost.useEffect(f,d);':args.path==="company"?'export const useCompanyOrderScope=()=>undefined;':'export const useTranslation=()=>({});export const getI18n=()=>({t:(_k,o)=>o.defaultValue});'}));
}}]});
const {useOrderSalesContext,orderSalesFilter}=await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);stop();
type Effect = { deps: unknown[]; run: () => void | (() => void); cleanup?: () => void };
class Host {
  constructor(public client: any, public enabled = true) {}
  private slots: unknown[] = [];
  private cursor = 0;
  private effectCursor = 0;
  private effects: Effect[] = [];
  private pending: { index: number; effect: Effect }[] = [];
  useState(initial: unknown) {
    const index = this.cursor++;
    if (!(index in this.slots)) this.slots[index] = initial;
    return [this.slots[index], (value: any) => { this.slots[index] = typeof value === "function" ? value(this.slots[index]) : value; }];
  }
  useEffect(run: Effect["run"], deps: unknown[]) {
    const index = this.effectCursor++;
    if (!this.effects[index] || deps.some((value, i) => value !== this.effects[index].deps[i]))
      this.pending.push({ index, effect: { deps, run } });
  }
  render() { globalThis.__orderSalesHost = this; this.cursor = 0; this.effectCursor = 0; return useOrderSalesContext(this.client, this.enabled); }
  mount() {
    const state = this.render();
    for (const { index, effect } of this.pending.splice(0)) {
      this.effects[index]?.cleanup?.();
      const cleanup = effect.run();
      this.effects[index] = { ...effect, cleanup: typeof cleanup === "function" ? cleanup : undefined };
    }
    return state;
  }
  unmount() { for (const effect of this.effects) effect.cleanup?.(); }
}

const settle=()=>new Promise<void>(resolve=>setImmediate(resolve));
test("Orders tracking reads only auth-only context and isolates actor responses without a Company directory",async()=>{
  const calls:string[]=[];const a=new Host({fetch:async(path:string)=>{calls.push(path);return {installed:true,user_id:"merchant_A"};}});const b=new Host({fetch:async(path:string)=>{calls.push(path);return {installed:true,user_id:"merchant_B"};}});
  a.mount();b.mount();await settle();assert.equal(a.render().context.user_id,"merchant_A");assert.equal(b.render().context.user_id,"merchant_B");assert.deepEqual(calls,Array(2).fill("/admin/b2b/sales-representative-context"));a.unmount();b.unmount();
  const denied=new Host({fetch:async()=>{throw Object.assign(Error("Actor denied"),{status:403});}});const allowed=new Host({fetch:async()=>({installed:true,user_id:"merchant_C"})});denied.mount();allowed.mount();await settle();assert.equal(denied.render().context,null);assert.equal(denied.render().error,"Actor denied");assert.equal(allowed.render().context.user_id,"merchant_C");denied.unmount();allowed.unmount();
  const filter=orderSalesFilter(true);assert.deepEqual(filter.options.map((option:any)=>option.value),["all","mine"]);assert.equal(filter.key,"portfolio");assert.equal(orderSalesFilter(false),undefined);assert.equal(orderSalesFilter(true,"company_A"),undefined);
});
test("a fixed Company context skips the optional probe; missing plugin adds no filter",async()=>{
  let calls=0;const client={fetch:async()=>{calls++;throw Object.assign(Error("Absent"),{status:404});}};const fixed=new Host(client,false);fixed.mount();await settle();assert.equal(calls,0);assert.equal(fixed.render().loading,false);fixed.unmount();
  const absent=new Host(client);absent.mount();await settle();assert.equal(absent.render().context,null);assert.equal(absent.render().error,"");assert.equal(calls,1);absent.unmount();
});
test("an explicitly unavailable portfolio skips the optional context probe", async () => {
  (globalThis as any).__loadingCommerce = true;
  let calls = 0;
  const host = new Host({ fetch: async () => { calls++; } });
  try {
    host.mount();
    await settle();
    assert.equal(calls, 0);
    assert.equal(host.render().loading, true);
    (globalThis as any).__loadingCommerce = false;
    (globalThis as any).__commerceSettings = { capabilities: { sales_representative: false } };
    host.mount();
    await settle();
    assert.equal(calls, 0);
    assert.deepEqual(host.render(), { context: null, loading: false, error: "" });
  } finally {
    host.unmount();
    delete (globalThis as any).__commerceSettings;
    delete (globalThis as any).__loadingCommerce;
  }
});
test("an order reader without store:read does not load store settings", async () => {
  (globalThis as any).__mayReadStore = false;
  const host = new Host({ fetch: async () => ({ installed: true }) });
  try {
    host.mount();
    await settle();
    assert.equal((globalThis as any).__settingsQueryEnabled, false);
  } finally {
    host.unmount();
    delete (globalThis as any).__mayReadStore;
  }
});
