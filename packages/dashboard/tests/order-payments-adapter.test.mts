import assert from "node:assert/strict"
import path from "node:path"
import test, { type TestContext } from "node:test"
import { build } from "vite"
import type { RollupOutput } from "rollup"
import { orderPaymentsAdapterVitePlugin, ORDER_PAYMENTS_ADAPTER } from "../config/index.mts"
import { tmpDir, write } from "./helpers.mts"

async function consumer(t: TestContext, adapter?: string) {
  const root = tmpDir(t)
  const entry = write(root, "entry.mjs", `import Adapter from ${JSON.stringify(ORDER_PAYMENTS_ADAPTER)};export default () => Adapter({order:{id:'order_native'},children:value=>value});`)
  if (adapter) write(root, "integrations/payment.mjs", adapter)
  const result = await build({
    root, configFile: false, logLevel: "silent",
    plugins: [orderPaymentsAdapterVitePlugin(adapter ? "integrations/payment.mjs" : undefined, root)],
    build: { write: false, minify: false, lib: { entry, formats: ["es"] }, rollupOptions: { external: [] } },
  }) as RollupOutput | RollupOutput[]
  const chunk = (Array.isArray(result) ? result : [result]).flatMap(value => value.output).find(value => value.type === "chunk")
  assert(chunk && chunk.type === "chunk")
  const loaded = await import(`data:text/javascript;base64,${Buffer.from(chunk.code).toString("base64")}`)
  return loaded.default()
}

test("the actual Vite consumer defaults to identity without any Bank or Core installed", async t => {
  assert.deepEqual(await consumer(t), {})
})

test("an application-selected build module supplies the optional presentation fields", async t => {
  const presentation = await consumer(t, `export default ({order,children})=>children({content:'Panel for '+order.id,paymentLabels:{pay_legacy:'Offline payment'},handledPendingSessionIds:['payses_offline'],handledPaymentIds:['pay_offline']});`)
  assert.deepEqual(presentation, { content: "Panel for order_native", paymentLabels: { pay_legacy: "Offline payment" }, handledPendingSessionIds: ["payses_offline"], handledPaymentIds: ["pay_offline"] })
})

test("an explicitly configured missing module fails rather than silently dropping the extension", t => {
  const root = tmpDir(t)
  assert.throws(() => orderPaymentsAdapterVitePlugin("not-installed.tsx", root), /ENOENT|application module/)
})
