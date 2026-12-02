import assert from "node:assert/strict"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
import { MutationObserver, QueryClient } from "@tanstack/react-query"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const state = {}
globalThis.__queryMutationInterop = state
const stubs = {
  "@tanstack/react-query": `export const useMutation = options => globalThis.__queryMutationInterop.createMutation(options)
export const useQuery = () => ({})
export const useInfiniteQuery = options => options
export const keepPreviousData = value => value`,
  "lib/client": `export const sdk = new Proxy({}, { get: (_, key) => globalThis.__queryMutationInterop.sdk[key] })`,
  "lib/query-client": `export const queryClient = new Proxy({}, { get: (_, key) => {
  const client = globalThis.__queryMutationInterop.client
  return typeof client[key] === "function" ? client[key].bind(client) : client[key]
} })`,
  "providers/commerce-space-provider": `export const useCommerceSpace = () => ({ sdk: globalThis.__queryMutationInterop.sdk, scope: key => key })`,
}
const { outputFiles } = await build({
  stdin: { contents: `export * from "./src/hooks/api/products.tsx"
export * from "./src/hooks/api/b2b.tsx"
export * from "./src/hooks/api/returns.tsx"
export * from "./src/hooks/api/views.tsx"`, resolveDir: root, loader: "ts" },
  bundle: true, write: false, format: "esm", platform: "node", packages: "external", logLevel: "silent",
  plugins: [{ name: "mutation-sdk-boundaries", setup(builder) {
    builder.onResolve({ filter: /(^@tanstack\/react-query$|\/(lib\/client|lib\/query-client|providers\/commerce-space-provider)(?:\.tsx?)?$)/ }, (args) => ({
      path: Object.keys(stubs).find(key => args.path === key || args.path.replace(/\.tsx?$/, "").endsWith(`/${key}`)), namespace: "stub",
    }))
    builder.onLoad({ filter: /.*/, namespace: "stub" }, args => ({ contents: stubs[args.path], loader: "js" }))
  } }],
})
stop()
const hooks = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString("base64")}`)

function setup(t, sdk) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  state.client = client
  state.sdk = sdk
  state.createMutation = options => {
    const observer = new MutationObserver(client, options)
    return { mutateAsync: variables => observer.mutate(variables) }
  }
  t.after(() => client.clear())
  return client
}

// The hook bodies and a real Query mutation/cache run here. Only React's hook
// entry point and HTTP SDK are replaced; callback arguments come from Query.
test("custom mutation callbacks retain invalidations and all four Query arguments", async t => {
  const data = { product: { id: "prod_1" } }
  const variables = { title: "Synthetic product" }
  const optimistic = { previous: "snapshot" }
  const meta = { source: "interop-fixture" }
  let mutationContext
  let received
  const client = setup(t, { admin: { product: { create: async payload => { assert.equal(payload, variables); return data } } } })
  const key = hooks.productsQueryKeys.list({ limit: 10 })
  client.setQueryData(key, { products: [] })
  const mutation = hooks.useCreateProduct({
    mutationKey: ["fixture", "product"], meta,
    onMutate: (value, context) => { assert.equal(value, variables); mutationContext = context; return optimistic },
    onSuccess: (...args) => {
      assert.equal(client.getQueryState(key).isInvalidated, true)
      received = args
    },
  })
  assert.equal(await mutation.mutateAsync(variables), data)
  assert.equal(received.length, 4)
  assert.equal(received[0], data)
  assert.equal(received[1], variables)
  assert.equal(received[2], optimistic)
  assert.equal(received[3], mutationContext)
  assert.equal(received[3].client, client)
  assert.equal(received[3].meta, meta)
})

test("a composed success callback forwards context and its promise is awaited", async t => {
  const data = { commerce: { mode: "mixed" } }
  const optimistic = { before: "b2b" }
  const client = setup(t, { client: { fetch: async () => data } })
  let context
  let release
  let entered
  const started = new Promise(resolve => { entered = resolve })
  const pending = new Promise(resolve => { release = resolve })
  let settled = false
  const mutation = hooks.useUpdateCommerceSettings({
    onMutate: (_, value) => { context = value; return optimistic },
    onSuccess: (value, _, result, actualContext) => {
      assert.equal(value, data)
      assert.equal(result, optimistic)
      assert.equal(actualContext, context)
      assert.equal(client.getQueryData(hooks.commerceSettingsQueryKeys.details()), data)
      entered()
      return pending
    },
    onSettled: () => { settled = true },
  })
  const completion = mutation.mutateAsync({ mode: "mixed" })
  // Also release on failure so this regression cannot leave a hanging test.
  completion.catch(() => entered())
  await started
  await new Promise(resolve => setImmediate(resolve))
  try { assert.equal(settled, false) } finally { release() }
  await completion
  assert.equal(settled, true)
})

test("view mutation error callbacks receive the optimistic result and actual Query context", async t => {
  const error = new Error("Synthetic SDK refusal")
  const optimistic = { prior: "view_1" }
  let context
  let received
  setup(t, { admin: { views: { setActiveConfiguration: async () => { throw error } } } })
  const mutation = hooks.useSetActiveViewConfiguration("products", {
    onMutate: (_, value) => { context = value; return optimistic },
    onError: (...args) => { received = args },
  })
  await assert.rejects(mutation.mutateAsync("view_2"), value => value === error)
  assert.equal(received.length, 4)
  assert.equal(received[0], error)
  assert.equal(received[1], "view_2")
  assert.equal(received[2], optimistic)
  assert.equal(received[3], context)
})

test("return shipping transports actionId separately while callbacks retain the input object", async t => {
  const variables = { actionId: "action_1", custom_amount: 500 }
  const data = { return: { id: "return_1" } }
  let transported
  let received
  setup(t, { admin: { return: { updateReturnShipping: async (...args) => { transported = args; return data } } } })
  const mutation = hooks.useUpdateReturnShipping("return_1", "order_1", { onSuccess: (...args) => { received = args } })
  assert.equal(await mutation.mutateAsync(variables), data)
  assert.deepEqual(transported, ["return_1", "action_1", { custom_amount: 500 }])
  assert.equal(received[1], variables)
  assert.equal(received.length, 4)
})

test("caller mutation functions retain their existing override and receive Query context", async t => {
  const data = { product: { id: "prod_custom" } }
  let context
  let received
  setup(t, { admin: { product: { create: async () => { throw new Error("The caller override must run") } } } })
  const mutation = hooks.useCreateProduct({
    onMutate: (_, value) => { context = value },
    mutationFn: async (_, value) => { assert.equal(value, context); return data },
    onSuccess: (...args) => { received = args },
  })
  assert.equal(await mutation.mutateAsync({ title: "Caller-owned transport" }), data)
  assert.equal(received[3], context)
})

test("infinite products retain selection, query keys and numeric page offsets", async t => {
  let request
  const response = { products: [], count: 75, offset: 40, limit: 20 }
  setup(t, { admin: { product: { list: async params => { request = params; return response } } } })
  const select = data => data
  const query = hooks.useInfiniteProducts({ limit: 20 }, { select })
  assert.equal(query.select, select)
  assert.equal(query.initialPageParam, 0)
  assert.equal(query.queryKey.at(-1), "__infinite")
  assert.equal(await query.queryFn({ pageParam: 40 }), response)
  assert.deepEqual(request, { limit: 20, offset: 40 })
  assert.equal(query.getNextPageParam(response), 60)
  assert.equal(query.getNextPageParam({ ...response, offset: 60 }), undefined)
})
