import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";

declare global {
  var __salesHost: Host;
  var __salesRequests: { calls: string[]; responses: (() => Promise<unknown>)[] };
}
const result = await build({
  stdin: { contents: `export {useSalesPortfolio,hasPortfolioList,representativeName,accountManagerFilter} from ${JSON.stringify(fileURLToPath(new URL("../src/admin/lib/sales-portfolio.tsx", import.meta.url)))};`, loader: "ts", resolveDir: fileURLToPath(new URL("../src/admin/lib/", import.meta.url)) },
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "session-and-http-boundaries", setup(builder) {
  builder.onResolve({filter:/^@medusajs\/dashboard\/hooks$/},()=>({path:"hooks",namespace:"permissions"}));
  builder.onLoad({filter:/.*/,namespace:"permissions"},()=>({loader:"js",contents:`export const usePermissions=()=>({hasPermission:p=>p==="store:read"&&globalThis.__mayReadStore!==false});`}));
  builder.onResolve({filter:/^@tanstack\/react-query$/},()=>({path:"query",namespace:"settings"}));
  builder.onLoad({filter:/.*/,namespace:"settings"},()=>({loader:"js",contents:`export const useQuery=({queryKey,enabled})=>({enabled:globalThis.__settingsQueryEnabled=enabled,isPending:globalThis.__loadingCommerce===true,data:queryKey.join("/") === "b2b-commerce-settings/detail" ? globalThis.__commerceSettings : undefined});`}));
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/(ui|dashboard\/components|icons))$/ }, args => ({ path: args.path, namespace: "boundary" }));
    builder.onResolve({ filter: /i18n\/core-labels$/ }, () => ({ path: "labels", namespace: "boundary" }));
    builder.onResolve({ filter: /^\.\/api$/ }, () => ({ path: "api", namespace: "boundary" }));
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "react" ? "export const useState=value=>globalThis.__salesHost.useState(value);export const useEffect=(run,deps)=>globalThis.__salesHost.useEffect(run,deps);"
      : args.path === "@medusajs/dashboard/components" ? "export const ActionMenu=()=>null;"
      : args.path === "@medusajs/icons" ? "export const PencilSquare=()=>null;"
      : args.path === "react/jsx-runtime" ? "export const jsx=()=>null;export const jsxs=jsx;"
      : args.path === "react-router-dom" ? "export const useSearchParams=()=>[new URLSearchParams(),()=>{}];export const useLocation=()=>({pathname:'/b2b/companies'});"
      : args.path === "labels" ? "export const coreLabel=value=>value;export const useCoreLocale=()=>{};"
      : args.path === "@medusajs/ui" ? "export const Badge=()=>null;export const Button=()=>null;export const Container=()=>null;export const Heading=()=>null;export const Text=()=>null;export const Drawer={};export const Label=()=>null;export const Select={};export const createDataTableColumnHelper=()=>({});"
      : "export const api=path=>{globalThis.__salesRequests.calls.push(path);const next=globalThis.__salesRequests.responses.shift();if(!next)throw Error('Unexpected request '+path);return next();};",
    }));
  } }],
});
const { useSalesPortfolio, hasPortfolioList, representativeName, accountManagerFilter } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);
stop();
type Effect = { deps: unknown[]; run: () => void | (() => void); cleanup?: () => void };
class Host {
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
  render() { globalThis.__salesHost = this; this.cursor = 0; this.effectCursor = 0; return useSalesPortfolio(); }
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
const actor = (user_id: string) => ({ installed: true, user_id, restricted: true, profile: { user_id, mode: "restricted", active: true } });
const settle = () => new Promise<void>(resolve => setImmediate(resolve));

test("Sales hook coalesces absence but never shares an actor context or authorization error between mounted sessions", async () => {
  globalThis.__salesRequests = { calls: [], responses: [async () => actor("merchant_A"), async () => actor("merchant_B")] };
  const a = new Host(), b = new Host();
  a.mount(); b.mount(); await settle();
  assert.equal(a.render().context.user_id, "merchant_A");
  assert.equal(b.render().context.user_id, "merchant_B");
  assert.equal(globalThis.__salesRequests.calls.length, 2);
  a.unmount(); b.unmount();

  globalThis.__salesRequests = { calls: [], responses: [async () => { throw Object.assign(Error("Actor A forbidden"), { status: 403 }); }, async () => actor("merchant_C")] };
  const denied = new Host(), allowed = new Host();
  denied.mount(); allowed.mount(); await settle();
  assert.equal(denied.render().error, "Actor A forbidden");
  assert.equal(denied.render().context, null);
  assert.equal(allowed.render().error, "");
  assert.equal(allowed.render().context.user_id, "merchant_C");
  assert.equal(globalThis.__salesRequests.calls.length, 2);
  denied.unmount(); allowed.unmount();

  globalThis.__salesRequests = { calls: [], responses: [async () => { throw Object.assign(Error("Route absent"), { status: 404 }); }] };
  const absentA = new Host(), absentB = new Host();
  absentA.mount(); absentB.mount(); await settle();
  assert.equal(absentA.render().context, null);
  assert.equal(absentB.render().context, null);
  assert.equal(absentA.render().error, "");
  assert.equal(absentB.render().loading, false);
  assert.equal(globalThis.__salesRequests.calls.length, 1);
  const nextScreen = new Host(); nextScreen.mount(); await settle();
  assert.equal(nextScreen.render().context, null);
  assert.equal(globalThis.__salesRequests.calls.length, 1);
  absentA.unmount(); absentB.unmount(); nextScreen.unmount();
});


test("Sales tracking filters are limited to Company and Order lists supported by V1", () => {
  for (const resource of ["companies", "orders"]) {
    assert.equal(hasPortfolioList(`/admin/b2b/${resource}`), true);
    assert.equal(hasPortfolioList(`/admin/b2b/${resource}?offset=20`), true);
  }
  for (const resource of ["buyers", "draft-orders", "quote-requests", "sales-proposals", "carts"])
    assert.equal(hasPortfolioList(`/admin/b2b/${resource}`), false, `${resource} has no V1 tracking filter`);
  assert.equal(hasPortfolioList("/admin/b2b/companies/company_a"), false);
});

test("account manager labels use names only and native filter options keep opaque IDs as values", () => {
 assert.equal(representativeName({first_name:" Ada ",last_name:"Lovelace",email:"hidden@example.test",name:"wrong"}),"Ada Lovelace");
 assert.equal(representativeName({email:"hidden@example.test",id:"user_hidden"}),"Unnamed user");
 const state={context:{restricted:false},representatives:[{user_id:"user_1",user:{first_name:"Ada",last_name:"Lovelace"}}]};
 assert.deepEqual(accountManagerFilter(state),[{key:"sales_representative_id",type:"select",label:"Account manager",searchable:true,multiple:false,options:[{value:"user_1",label:"Ada Lovelace"}]}]);
 assert.deepEqual(accountManagerFilter({...state,context:{restricted:true}}),[]);
});

test("the public sales portfolio entry ships its commerce settings hook", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok(pkg.files.includes("src/admin/lib/sales-portfolio.tsx"));
  assert.ok(pkg.files.includes("src/admin/lib/use-portfolio-availability.ts"));
});
