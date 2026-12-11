import assert from "node:assert/strict"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"

type Tree = { type: string; props: Record<string, any> }
type Effect = { deps: unknown[]; run: () => void | (() => void); cleanup?: () => void }
declare global { var __receiveSave: Host }
const built = await build({
  entryPoints: [fileURLToPath(new URL("../src/routes/orders/order-receive-return/components/order-receive-return-form/order-receive-return-form.tsx", import.meta.url))],
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "receive-public-boundaries", setup(builder) {
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-hook-form|react-i18next|@hookform\/resolvers\/zod|@medusajs\/ui|@medusajs\/icons)$/ }, args => ({ path: args.path, namespace: "boundary" }))
    builder.onResolve({ filter: /hooks\/api\/returns$/ }, () => ({ path: "returns", namespace: "boundary" }))
    builder.onResolve({ filter: /hooks\/api\/orders$/ }, () => ({ path: "preview", namespace: "boundary" }))
    builder.onResolve({ filter: /hooks\/api$/ }, () => ({ path: "stock", namespace: "boundary" }))
    builder.onResolve({ filter: /use-resource-permissions$/ }, () => ({ path: "permissions", namespace: "boundary" }))
    builder.onResolve({ filter: /components\/common\/form$/ }, () => ({ path: "form", namespace: "boundary" }))
    builder.onResolve({ filter: /components\/common\/thumbnail$/ }, () => ({ path: "thumbnail", namespace: "boundary" }))
    builder.onResolve({ filter: /components\/modals$/ }, () => ({ path: "modal", namespace: "boundary" }))
    builder.onResolve({ filter: /keybound-form$/ }, () => ({ path: "keybound", namespace: "boundary" }))
    builder.onResolve({ filter: /money-amount-helpers$/ }, () => ({ path: "money", namespace: "boundary" }))
    builder.onResolve({ filter: /providers\/commerce-space-provider$/ }, () => ({ path: "space", namespace: "boundary" }))
    builder.onResolve({ filter: /^\.\/dismissed-quantity$/ }, () => ({ path: "damaged", namespace: "boundary" }))
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "react" ? "export const useRef=value=>globalThis.__receiveSave.useRef(value);export const useState=value=>globalThis.__receiveSave.useState(value);export const useMemo=(run,deps)=>globalThis.__receiveSave.useMemo(run,deps);export const useEffect=(run,deps)=>globalThis.__receiveSave.useEffect(run,deps);"
      : args.path === "react/jsx-runtime" ? "export const jsx=(type,props)=>({type,props});export const jsxs=jsx;"
      : args.path === "react-hook-form" ? "export const useForm=options=>globalThis.__receiveSave.useForm(options);"
      : args.path === "@hookform/resolvers/zod" ? "export const zodResolver=()=>({});"
      : args.path === "react-i18next" ? "export const useTranslation=()=>({t:key=>key});"
      : args.path === "@medusajs/ui" ? "export const Alert='Alert',Button='Button',Input='Input',Switch='Switch',Text='Text';export const toast={error:(...args)=>globalThis.__receiveSave.errors.push(args),success:(...args)=>globalThis.__receiveSave.successes.push(args)};"
      : args.path === "@medusajs/icons" ? "export const ArrowRight='ArrowRight';"
      : args.path === "preview" ? "export const useOrderPreview=()=>{const host=globalThis.__receiveSave;return {refetch:()=>host.refetch()}};"
      : args.path === "stock" ? "export const useStockLocation=()=>({});"
      : args.path === "permissions" ? "export const useOrderPermissions=()=>({canUpdate:true});"
      : args.path === "returns" ? `const operation=name=>{const host=globalThis.__receiveSave;return {mutateAsync:input=>host.mutate(name,input)}};export const useAddReceiveItems=()=>operation('add-received');export const useUpdateReceiveItem=()=>operation('update-received');export const useRemoveReceiveItems=()=>operation('remove-received');export const useAddDismissItems=()=>operation('add-damaged');export const useUpdateDismissItem=()=>operation('update-damaged');export const useRemoveDismissItem=()=>operation('remove-damaged');export const useConfirmReturnReceive=()=>operation('confirm');export const useCancelReceiveReturn=()=>operation('cancel');`
      : args.path === "form" ? "export const Form={Field:'Field',Item:'Item',Control:'Control',Label:'Label',Hint:'Hint',ErrorMessage:'ErrorMessage'};"
      : args.path === "thumbnail" ? "export const Thumbnail='Thumbnail';"
      : args.path === "modal" ? "export const RouteDrawer={Form:'DrawerForm',Body:'Body',Footer:'Footer',Close:'Close'};export const useRouteModal=()=>{const host=globalThis.__receiveSave;return {handleSuccess:path=>host.destinations.push(path)}};"
      : args.path === "keybound" ? "export const KeyboundForm='KeyboundForm';"
      : args.path === "money" ? "export const getStylizedAmount=()=>'';"
      : args.path === "space" ? "export const useSpacePath=()=>path=>'/b2b'+path;"
      : "export default 'DismissedQuantity';",
    }))
  } }],
})
const { OrderReceiveReturnForm } = await import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`)
stop()

// Run the actual form and its blur/submit callbacks. The host supplies React
// lifecycle and controlled-field/SDK boundaries; it is not a browser event trace.
class Host {
  slots: any[] = []
  effects: Effect[] = []
  pending: { index: number; effect: Effect }[] = []
  cursor = 0
  effectCursor = 0
  values: any
  received = 0
  damaged = 0
  failWrites = false
  events: { kind: string; input?: any; received?: number; damaged?: number }[] = []
  errors: unknown[][] = []
  successes: unknown[][] = []
  destinations: string[] = []
  blockedRefetch?: Promise<any>
  readonly order = { id: "order_A", currency_code: "eur", items: [{ id: "line_A", title: "A", quantity: 3 }] }
  readonly orderReturn = { id: "return_A", items: [{ item_id: "line_A", quantity: 3, received_quantity: 0 }] }
  readonly preview = { id: "order_A", items: [{ id: "line_A", quantity: 3, title: "A", actions: [] }], total: 0, summary: { pending_difference: 0 } }
  snapshot() {
    return { data: { order: { items: [{ id: "line_A", actions: [
      ...(this.received ? [{ id: "receive_action", action: "RECEIVE_RETURN_ITEM", details: { quantity: this.received } }] : []),
      ...(this.damaged ? [{ id: "damage_action", action: "RECEIVE_DAMAGED_RETURN_ITEM", details: { quantity: this.damaged } }] : []),
    ] }] } } }
  }
  refetch() {
    this.events.push({ kind: "read" })
    if (this.blockedRefetch) { const result = this.blockedRefetch; this.blockedRefetch = undefined; return result }
    return Promise.resolve(this.snapshot())
  }
  async mutate(kind: string, input: any) {
    this.events.push({ kind, input, received: this.received, damaged: this.damaged })
    if (this.failWrites && /^(add|update|remove)/.test(kind)) throw Error("Write refused")
    if (kind === "add-received") this.received = input.items[0].quantity
    if (kind === "update-received") this.received = input.quantity
    if (kind === "remove-received") this.received = 0
    if (kind === "add-damaged") this.damaged = input.items[0].quantity
    if (kind === "update-damaged") this.damaged = input.quantity
    if (kind === "remove-damaged") this.damaged = 0
  }
  useRef(value: unknown) { const index = this.cursor++; return this.slots[index] ||= { current: value } }
  useState(initial: unknown) {
    const index = this.cursor++
    if (!(index in this.slots)) this.slots[index] = initial
    return [this.slots[index], (value: any) => { this.slots[index] = typeof value === "function" ? value(this.slots[index]) : value }]
  }
  useMemo(run: () => unknown, deps: unknown[]) {
    const index = this.cursor++
    const previous = this.slots[index]
    if (!previous || deps.some((value, i) => value !== previous.deps[i])) this.slots[index] = { deps, value: run() }
    return this.slots[index].value
  }
  useEffect(run: Effect["run"], deps: unknown[]) {
    const index = this.effectCursor++
    if (!this.effects[index] || deps.some((value, i) => value !== this.effects[index].deps[i])) this.pending.push({ index, effect: { deps, run } })
  }
  value(path: string) { return path.split(".").reduce((value, key) => value[key], this.values) }
  set(path: string, value: unknown) {
    const keys = path.split(".")
    const last = keys.pop()!
    keys.reduce((value, key) => value[key], this.values)[last] = value
  }
  useForm(options: any) {
    this.values ||= structuredClone(options.defaultValues)
    return { control: {}, getValues: (path: string) => this.value(path), setValue: (path: string, value: unknown) => this.set(path, value), watch: (path: string) => this.value(path), handleSubmit: (callback: (data: any) => Promise<void>) => async () => callback(structuredClone(this.values)) }
  }
  render() {
    globalThis.__receiveSave = this
    this.cursor = 0; this.effectCursor = 0
    return OrderReceiveReturnForm({ order: this.order, preview: this.preview, orderReturn: this.orderReturn }) as Tree
  }
  mount() {
    Reflect.set(globalThis, "window", { location: { pathname: "/b2b/orders/order_A/receive" } })
    this.render()
    for (const { index, effect } of this.pending.splice(0)) {
      this.effects[index]?.cleanup?.()
      const cleanup = effect.run()
      this.effects[index] = { ...effect, cleanup: typeof cleanup === "function" ? cleanup : undefined }
    }
  }
  nodes(tree?: Tree): Tree[] {
    if (!arguments.length) tree = this.render()
    if (!tree || typeof tree !== "object") return []
    if (tree.type === "Field") {
      const name = tree.props.name
      const field = { name, value: this.value(name), onChange: (value: unknown) => this.set(name, value), onBlur() {} }
      return this.nodes(tree.props.render({ field }))
    }
    return [tree, ...[tree.props?.children].flat(Infinity).flatMap(child => this.nodes(child))]
  }
  input() { return this.nodes().find(node => node.type === "Input" && node.props.name === "items.0.quantity")! }
  save() { return this.nodes().find(node => node.type === "Button" && node.props.type === "submit")! }
  submit() { return this.nodes().find(node => node.type === "KeyboundForm")!.props.onSubmit() as Promise<void> }
  clickSave() {
    // Native disabled buttons cannot dispatch the click's form submission.
    if (this.save().props.disabled) return undefined
    return this.submit()
  }
  unmount() { for (const effect of this.effects) effect.cleanup?.() }
}
const settle = () => new Promise<void>(resolve => setImmediate(resolve))
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done }); return { promise, resolve } }

test("focused quantity blur followed by the first Save click waits for its write then confirms once", async () => {
  const host = new Host(); host.mount()
  const pending = deferred<any>(); host.blockedRefetch = pending.promise
  host.input().props.onChange({ target: { value: "1" } })
  host.input().props.onBlur()
  assert.equal(host.save().props.disabled, false, "blur must not suppress the pending click")
  const submitted = host.clickSave(); assert.ok(submitted)
  assert.equal(host.save().props.disabled, true, "submission still prevents double actions")
  const duplicate = host.submit()
  await settle()
  assert.equal(host.events.filter(event => event.kind === "confirm").length, 0)
  pending.resolve(host.snapshot())
  await Promise.all([submitted, duplicate])
  const confirmations = host.events.filter(event => event.kind === "confirm")
  assert.equal(confirmations.length, 1)
  assert.equal(confirmations[0].received, 1)
  assert.deepEqual(confirmations[0].input, { no_notification: true })
  assert.deepEqual(host.destinations, ["/b2b/orders/order_A"])
  assert.equal(host.errors.length, 0)
  host.unmount()
})
test("Save waits behind multiple already queued edits and confirms the current validated snapshot", async () => {
  const host = new Host(); host.mount()
  const pending = deferred<any>(); host.blockedRefetch = pending.promise
  for (const quantity of ["1", "2"]) { host.input().props.onChange({ target: { value: quantity } }); host.input().props.onBlur() }
  host.input().props.onChange({ target: { value: "3" } })
  const submitted = host.clickSave(); assert.ok(submitted)
  host.input().props.onBlur() // disabling a focused input can emit this late blur
  await settle()
  assert.equal(host.events.filter(event => event.kind === "confirm").length, 0)
  pending.resolve(host.snapshot())
  await submitted
  const writes = host.events.filter(event => event.kind === "add-received" || event.kind === "update-received")
  assert.deepEqual(writes.map(event => event.input.items?.[0].quantity ?? event.input.quantity), [1, 2, 3])
  assert.equal(host.events.filter(event => event.kind === "confirm").length, 1)
  assert.equal(host.received, 3)
  host.unmount()
})
test("a failed quantity write cannot confirm and a fresh explicit Save may recover", async () => {
  const host = new Host(); host.mount(); host.failWrites = true
  host.input().props.onChange({ target: { value: "1" } }); host.input().props.onBlur()
  const submitted = host.clickSave(); assert.ok(submitted); await submitted
  assert.equal(host.events.filter(event => event.kind === "confirm").length, 0)
  assert.equal(host.destinations.length, 0)
  assert.ok(host.errors.length > 0)
  assert.equal(host.save().props.disabled, false)
  host.failWrites = false
  await host.clickSave()
  assert.equal(host.events.filter(event => event.kind === "confirm").length, 1)
  host.unmount()
})
test("received plus damaged quantity above the requested amount still refuses Save before any confirmation", async () => {
  const host = new Host(); host.mount()
  host.set("items.0.quantity", 2); host.set("items.0.dismissed_quantity", 2)
  await host.clickSave()
  assert.equal(host.events.filter(event => event.kind === "confirm").length, 0)
  assert.equal(host.destinations.length, 0)
  assert.ok(host.errors.length > 0)
  assert.equal(host.received, 0); assert.equal(host.damaged, 0)
  host.unmount()
})
