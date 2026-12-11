import assert from "node:assert/strict"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"

type Flow = "return_request" | "claim" | "exchange" | "edit"
type Preview = { id: string; order_change: Record<string, string> | null }
type Tree = { type: unknown; props: Record<string, any> }
type Effect = { deps: unknown[]; run: () => void | (() => void); cleanup?: () => void }
declare global { var __rmaIntentHost: IntentHost }
const source = fileURLToPath(new URL("../src/", import.meta.url))
const entries = {
  ReturnCreate: "routes/orders/order-create-return/return-create.tsx",
  ClaimCreate: "routes/orders/order-create-claim/claim-create.tsx",
  ExchangeCreate: "routes/orders/order-create-exchange/exchange-create.tsx",
  OrderEditCreate: "routes/orders/order-create-edit/order-edit-create.tsx",
}
const result = await build({
  stdin: { contents: [
    ...Object.entries(entries).map(([name, file]) => `export { ${name} } from ${JSON.stringify(path.join(source, file))};`),
    `export { useOrderChangeIntent } from ${JSON.stringify(path.join(source, "hooks/use-order-change-intent.ts"))};`,
  ].join("\n"), resolveDir: source, loader: "tsx" },
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "creator-public-boundaries", setup(builder) {
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-router-dom|react-i18next|@medusajs\/ui)$/ }, args => ({ path: args.path, namespace: "boundary" }))
    builder.onResolve({ filter: /hooks\/api\/(orders|returns|claims|exchanges|order-edits)$/ }, args => ({ path: args.path.split("/").at(-1)!, namespace: "boundary" }))
    builder.onResolve({ filter: /components\/modals$/ }, () => ({ path: "modal", namespace: "boundary" }))
    builder.onResolve({ filter: /components\/(return|claim|exchange|order-edit)-create-form$/ }, () => ({ path: "forms", namespace: "boundary" }))
    builder.onResolve({ filter: /order-detail\/constants$/ }, () => ({ path: "constants", namespace: "boundary" }))
    builder.onResolve({ filter: /providers\/commerce-space-provider$/ }, () => ({ path: "space", namespace: "boundary" }))
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "react" ? "export const useRef=value=>globalThis.__rmaIntentHost.useRef(value);export const useState=value=>globalThis.__rmaIntentHost.useState(value);export const useEffect=(run,deps)=>globalThis.__rmaIntentHost.useEffect(run,deps);"
      : args.path === "react/jsx-runtime" ? "export const jsx=(type,props)=>({type,props});export const jsxs=jsx;"
      : args.path === "react-router-dom" ? "export const useParams=()=>({id:globalThis.__rmaIntentHost.order.id});export const useNavigate=()=>{const host=globalThis.__rmaIntentHost;return (...args)=>host.navigate(...args)};"
      : args.path === "react-i18next" ? "export const useTranslation=()=>({t:key=>key});"
      : args.path === "@medusajs/ui" ? "export const toast={error:value=>globalThis.__rmaIntentHost.toast(value)};"
      : args.path === "orders" ? "export const useOrder=()=>({order:globalThis.__rmaIntentHost.order});export const useOrderPreview=()=>({order:globalThis.__rmaIntentHost.preview,isFetchedAfterMount:globalThis.__rmaIntentHost.previewFetched,isFetching:globalThis.__rmaIntentHost.previewFetching});"
      : args.path === "returns" ? "export const useInitiateReturn=()=>{const host=globalThis.__rmaIntentHost;return {mutateAsync:body=>host.create('return_request',body)}};export const useReturn=(id,_,options)=>({return:id&&options.enabled?{id}:undefined});"
      : args.path === "claims" ? "export const useCreateClaim=()=>{const host=globalThis.__rmaIntentHost;return {mutateAsync:body=>host.create('claim',body)}};export const useClaim=(id,_,options)=>({claim:id&&options.enabled?{id,return_id:id+'_return'}:undefined});"
      : args.path === "exchanges" ? "export const useCreateExchange=()=>{const host=globalThis.__rmaIntentHost;return {mutateAsync:body=>host.create('exchange',body)}};export const useExchange=(id,_,options)=>({exchange:id&&options.enabled?{id,return_id:id+'_return'}:undefined});"
      : args.path === "order-edits" ? "export const useCreateOrderEdit=()=>{const host=globalThis.__rmaIntentHost;return {mutateAsync:async body=>{const result=await host.create('edit',body);if(host.order.id===body.order_id)host.preview={id:body.order_id,order_change:{change_type:'edit',id:'change_'+body.order_id}};return result}}};"
      : args.path === "modal" ? "export const RouteFocusModal='RouteFocusModal';"
      : args.path === "forms" ? "export const ReturnCreateForm='ReturnCreateForm';export const ClaimCreateForm='ClaimCreateForm';export const ExchangeCreateForm='ExchangeCreateForm';export const OrderEditCreateForm='OrderEditCreateForm';"
      : args.path === "constants" ? "export const DEFAULT_FIELDS='native-fields';"
      : "export const useSpacePath=()=>path=>'/b2b'+path;",
    }))
  } }],
})
const creators = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`)
stop()

// The actual creators and actual shared hook run here; only React's lifecycle,
// current route, server hooks, and presentation boundaries are supplied. Setter
// attempts after cleanup are deliberately recorded, never hidden by the host.
class IntentHost {
  order: { id: string }
  preview: Preview | undefined
  previewFetched = true
  previewFetching = false
  writes = 0
  requests: { flow: Flow; body: Record<string, unknown> }[] = []
  notifications: unknown[] = []
  navigations: unknown[][] = []
  private slots: any[] = []
  private effects: Effect[] = []
  private pending: { index: number; effect: Effect }[] = []
  private cursor = 0
  private effectCursor = 0
  readonly request?: (flow: Flow, body: Record<string, unknown>) => Promise<any>
  constructor(id = "order_A", request?: (flow: Flow, body: Record<string, unknown>) => Promise<any>) {
    this.request = request
    this.order = { id }
    this.preview = { id, order_change: null }
  }
  create(flow: Flow, body: Record<string, unknown>) {
    this.requests.push({ flow, body })
    return this.request ? this.request(flow, body) : Promise.resolve(response(flow, String(body.order_id)))
  }
  navigate(...args: unknown[]) { this.navigations.push(args) }
  toast(value: unknown) { this.notifications.push(value) }
  useRef(value: unknown) {
    const index = this.cursor++
    if (!(index in this.slots)) this.slots[index] = { current: value }
    return this.slots[index]
  }
  useState(initial?: unknown) {
    const index = this.cursor++
    if (!(index in this.slots)) this.slots[index] = typeof initial === "function" ? initial() : initial
    return [this.slots[index], (value: any) => {
      this.writes++
      this.slots[index] = typeof value === "function" ? value(this.slots[index]) : value
    }]
  }
  useEffect(run: Effect["run"], deps: unknown[]) {
    const index = this.effectCursor++
    const previous = this.effects[index]
    if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i])))
      this.pending.push({ index, effect: { deps, run } })
  }
  render(component: string): Tree {
    this.cursor = 0
    this.effectCursor = 0
    globalThis.__rmaIntentHost = this
    return creators[component]()
  }
  hook(options: Record<string, unknown>) {
    this.cursor = 0
    this.effectCursor = 0
    globalThis.__rmaIntentHost = this
    return creators.useOrderChangeIntent({previewReady:true,...options})
  }
  commit() {
    for (const { index, effect } of this.pending.splice(0)) {
      this.effects[index]?.cleanup?.()
      const cleanup = effect.run()
      this.effects[index] = { ...effect, cleanup: typeof cleanup === "function" ? cleanup : undefined }
    }
  }
  mount(component: string) { const tree = this.render(component); this.commit(); return tree }
  replayEffects() {
    for (const effect of this.effects) {
      effect.cleanup?.()
      const cleanup = effect.run()
      effect.cleanup = typeof cleanup === "function" ? cleanup : undefined
    }
  }
  unmount() { for (const effect of this.effects) effect.cleanup?.() }
}
const cases: { component: string; flow: Flow; entity?: string; field?: string; message: string }[] = [
  { component: "ReturnCreate", flow: "return_request", entity: "activeReturn", field: "return_id", message: "orders.returns.activeChangeError" },
  { component: "ClaimCreate", flow: "claim", entity: "claim", field: "claim_id", message: "orders.claims.activeChangeError" },
  { component: "ExchangeCreate", flow: "exchange", entity: "exchange", field: "exchange_id", message: "orders.exchanges.activeChangeError" },
  { component: "OrderEditCreate", flow: "edit", message: "orders.edits.activeChangeError" },
]
const response = (flow: Flow, id: string) => flow === "return_request" ? { return: { id: `return_${id}` } }
  : flow === "claim" ? { claim: { id: `claim_${id}` } }
  : flow === "exchange" ? { exchange: { id: `exchange_${id}` } } : {}
const settle = () => new Promise<void>(resolve => setImmediate(resolve))
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}
const form = (tree: Tree) => tree.props.children?.props

for (const current of cases) {
  test(`${current.flow}: confirmation and cancellation preview resets cannot create a second intent`, async () => {
    for (const closingAction of ["confirm", "cancel"]) {
      const host = new IntentHost()
      host.mount(current.component)
      await settle()
      const opened = form(host.mount(current.component))
      assert.ok(opened, `${closingAction}: native form is available`)
      if (current.entity) assert.ok(opened[current.entity].id)
      assert.deepEqual(host.requests, [{ flow: current.flow, body: current.flow === "claim" ? { order_id: "order_A", type: "replace" } : { order_id: "order_A" } }])
      host.preview = { id: "order_A", order_change: null }
      host.mount(current.component)
      await settle()
      host.mount(current.component)
      assert.equal(host.requests.length, 1, `${closingAction}: no re-init while creator is closing`)
      host.unmount()
    }
  })
  test(`${current.flow}: StrictMode effect replay shares the pending request and ignores unmounted completions`, async () => {
    const pending = deferred<any>()
    const host = new IntentHost("order_A", () => pending.promise)
    host.mount(current.component)
    host.replayEffects()
    assert.equal(host.requests.length, 1)
    pending.resolve(response(current.flow, "order_A"))
    await settle()
    assert.ok(form(host.render(current.component)))
    assert.equal(host.writes, 1)
    host.replayEffects()
    await settle()
    assert.equal(host.requests.length, 1)
    host.unmount()
    const late = deferred<any>()
    const closed = new IntentHost("order_closed", () => late.promise)
    closed.mount(current.component)
    closed.unmount()
    const writes = closed.writes
    late.resolve(response(current.flow, "order_closed"))
    await settle()
    assert.equal(closed.writes, writes)
    assert.deepEqual(closed.notifications, [])
    assert.deepEqual(closed.navigations, [])
  })
  test(`${current.flow}: matching active flow resumes without a POST, foreign flow retains its refusal`, async () => {
    const matching = new IntentHost()
    matching.preview = { id: "order_A", order_change: { change_type: current.flow, ...(current.field ? { [current.field]: "already_pending" } : {}) } }
    matching.mount(current.component)
    await settle()
    const rendered = form(matching.mount(current.component))
    assert.ok(rendered)
    if (current.entity) assert.equal(rendered[current.entity].id, "already_pending")
    matching.preview = { id: "order_A", order_change: null }
    matching.mount(current.component)
    await settle()
    assert.equal(matching.requests.length, 0)
    matching.unmount()
    const foreign = new IntentHost()
    foreign.preview = { id: "order_A", order_change: { change_type: current.flow === "claim" ? "exchange" : "claim", claim_id: "foreign_change" } }
    foreign.mount(current.component)
    await settle()
    assert.equal(foreign.requests.length, 0)
    assert.deepEqual(foreign.notifications, [current.message])
    assert.deepEqual(foreign.navigations, [["/b2b/orders/order_A", { replace: true }]])
    foreign.preview = { id: "order_A", order_change: null }
    foreign.mount(current.component)
    await settle()
    assert.equal(foreign.requests.length, 0)
    assert.equal(foreign.notifications.length, 1)
    foreign.unmount()
  })
  test(`${current.flow}: rejected creation never auto-retries but a genuinely new mount may retry`, async () => {
    const host = new IntentHost("order_A", async () => { throw Error("Creation refused") })
    host.mount(current.component)
    await settle()
    assert.deepEqual(host.notifications, ["Creation refused"])
    assert.deepEqual(host.navigations, [["/b2b/orders/order_A", { replace: true }]])
    host.preview = { id: "order_A", order_change: null }
    host.mount(current.component)
    await settle()
    assert.equal(host.requests.length, 1)
    assert.equal(host.notifications.length, 1)
    host.unmount()
    const retry = new IntentHost("order_A")
    retry.mount(current.component)
    await settle()
    assert.equal(retry.requests.length, 1)
    retry.unmount()
  })
  test(`${current.flow}: different orders do not share a module lock or receive an older order's result`, async () => {
    const first = deferred<any>()
    const host = new IntentHost("order_A", (_flow, body) => body.order_id === "order_A" ? first.promise : Promise.resolve(response(current.flow, "order_B")))
    host.mount(current.component)
    const independent = new IntentHost("order_C")
    independent.mount(current.component)
    assert.equal(independent.requests.length, 1)
    host.order = { id: "order_B" }
    host.preview = { id: "order_B", order_change: null }
    host.mount(current.component)
    await settle()
    const rendered = form(host.render(current.component))
    assert.ok(rendered)
    if (current.entity) assert.match(rendered[current.entity].id, /order_B$/)
    const writesBeforeOldResponse = host.writes
    first.resolve(response(current.flow, "order_A"))
    await settle()
    assert.equal(host.writes, writesBeforeOldResponse)
    assert.deepEqual(host.requests.map(request => request.body.order_id), ["order_A", "order_B"])
    assert.deepEqual(host.notifications, [])
    host.order = { id: "order_A" }
    host.preview = { id: "order_A", order_change: null }
    host.mount(current.component)
    await settle()
    if (current.entity) assert.match(form(host.render(current.component))[current.entity].id, /order_A$/)
    assert.equal(host.requests.length, 2, "returning to this mounted intent does not recreate it")
    host.unmount()
    independent.unmount()
  })
}

test("creator notification exceptions and rejections never retry the request or escape asynchronously", async () => {
  for (const callback of [() => { throw Error("Navigation failed") }, () => Promise.reject(Error("Async notification failed"))]) {
    const host = new IntentHost()
    let calls = 0
    const options = { orderId: "order_A", preview: host.preview, changeType: "claim", create: async () => { calls++; throw Error("Create failed") }, onActiveChange: callback, onError: callback }
    host.hook(options)
    host.commit()
    await settle()
    assert.equal(calls, 1)
    host.hook({ ...options, preview: { id: "order_A", order_change: null } })
    host.commit()
    await settle()
    assert.equal(calls, 1)
    host.unmount()
  }
})
test("missing preview and a preview belonging to another order cannot create an intent", async () => {
  for (const preview of [undefined, { id: "other_order", order_change: null }]) {
    const host = new IntentHost()
    host.preview = preview
    host.mount("ReturnCreate")
    await settle()
    assert.deepEqual(host.requests, [])
    host.unmount()
  }
})

test("synchronous create failure is consumed once and foreign-flow notification failure cannot create a request", async () => {
  for (const conflict of [false, true]) {
    const host = new IntentHost()
    let calls = 0
    let notices = 0
    const preview = conflict ? { id: "order_A", order_change: { change_type: "exchange", exchange_id: "existing_exchange" } } : host.preview
    const options = { orderId: "order_A", preview, changeType: "claim", create: () => { calls++; throw Error("Synchronous create failure") }, onActiveChange: () => { notices++; return Promise.reject(Error("Navigation rejected")) }, onError: () => { notices++; throw Error("Notification failed") } }
    assert.doesNotThrow(() => { host.hook(options); host.commit() })
    await settle()
    host.hook({ ...options, preview: { id: "order_A", order_change: null } })
    host.commit()
    await settle()
    assert.equal(calls, conflict ? 0 : 1)
    assert.equal(notices, 1)
    host.unmount()
  }
})


test("an order still loading has no intent or active result", async () => {
  const host = new IntentHost()
  let calls = 0
  for (const preview of [undefined, host.preview]) {
    assert.doesNotThrow(() => {
      const active = host.hook({ orderId: undefined, preview, changeType: "return_request", create: async () => { calls++; return "unexpected" }, onActiveChange() {}, onError() {} })
      assert.equal(active, undefined)
      host.commit()
    })
  }
  await settle()
  assert.equal(calls, 0)
  host.unmount()
})

for (const current of cases) test(`${current.flow}: a warm stale preview is ignored until the mounted route receives its fresh preview`,async()=>{
  const host=new IntentHost()
  host.preview={id:"order_A",order_change:{change_type:current.flow,...(current.field?{[current.field]:"obsolete_change"}:{})}}
  host.previewFetched=false;host.previewFetching=true
  host.mount(current.component);host.replayEffects();await settle()
  assert.equal(host.requests.length,0);assert.deepEqual(host.navigations,[])
  assert.equal(form(host.render(current.component)),undefined)
  host.preview={id:"order_A",order_change:null};host.previewFetched=true;host.previewFetching=false
  host.mount(current.component);host.replayEffects();await settle()
  assert.equal(host.requests.length,1)
  const opened=form(host.render(current.component));assert.ok(opened)
  if(current.entity)assert.notEqual(opened[current.entity].id,"obsolete_change")
  host.unmount()
})
