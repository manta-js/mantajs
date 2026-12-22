import assert from "node:assert/strict"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import test from "node:test"
import { build, stop } from "esbuild"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { record, callable } from "./helpers.mts"
import { reconcileCreatedRules, type DraftRule, type RuleCommit } from "../src/lib/commerce-space/promotion-rule-commit.ts"

type Fixture = {
  space?: "b2b" | "b2c";
  preflight: () => Promise<void>; save: () => Promise<void>;
  add: (payload: { rules: DraftRule[] }) => Promise<unknown>;
  remove: (payload: { rule_ids: string[] }) => Promise<unknown>;
  update: (payload: { rules: DraftRule[] }) => Promise<unknown>;
  application: () => Promise<void>;
  props?: { handleSubmit: (removed: { id: string; attribute: string; disguised: boolean }[], onCommit: (result: RuleCommit) => void) => (data: { rules: DraftRule[] }) => Promise<void> };
}
declare global { var __offerRetry: Fixture }
const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../src")
const result = await build({
  entryPoints: [path.join(root, "routes/promotions/common/edit-rules/components/edit-rules-wrapper/edit-rules-wrapper.tsx")],
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "native-writes", setup(builder) {
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }))
    builder.onResolve({ filter: /^@medusajs\/ui$|components\/modals$|hooks\/api\/promotions$|hooks\/use-offer-targeting$|providers\/commerce-space-provider$|^\.\.\/edit-rules-form$/ }, args => ({ path: args.path, namespace: "boundary" }))
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "@medusajs/ui" ? "export const toast={error:message=>{throw new Error(message)}};"
      : args.path.endsWith("modals") ? "export const useRouteModal=()=>({handleSuccess(){}});"
      : args.path.endsWith("use-offer-targeting") ? "export const useOfferTargeting=()=>({preflight:()=>globalThis.__offerRetry.preflight(),save:()=>globalThis.__offerRetry.save()});"
      : args.path.endsWith("commerce-space-provider") ? "export const useCommerceSpace=()=>({space:globalThis.__offerRetry.space||'b2b'});"
      : args.path.endsWith("edit-rules-form") ? "export const EditRulesForm=props=>{globalThis.__offerRetry.props=props;return null;};"
      : "export const useUpdatePromotion=()=>({mutateAsync:(...args)=>globalThis.__offerRetry.application(...args)}); export const usePromotionAddRules=()=>({mutateAsync:(...args)=>globalThis.__offerRetry.add(...args)}); export const usePromotionRemoveRules=()=>({mutateAsync:(...args)=>globalThis.__offerRetry.remove(...args)}); export const usePromotionUpdateRules=()=>({mutateAsync:(...args)=>globalThis.__offerRetry.update(...args),isPending:false});",
    }))
  } }],
})
stop()
const loaded = record(await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`))
callable(loaded.EditRulesWrapper)
const Wrapper = loaded.EditRulesWrapper as React.ComponentType<{ promotion: { id: string }; rules: unknown[]; ruleType: string }>
const mount = (ruleType = "rules") => {
  renderToStaticMarkup(React.createElement(Wrapper, { promotion: { id: "promo" }, rules: [], ruleType }))
  assert.ok(globalThis.__offerRetry.props)
  return globalThis.__offerRetry.props
}
test("preflight failure prevents every native write", async () => {
  let writes = 0
  globalThis.__offerRetry = { preflight: async () => { throw Error("101 targets") }, save: async () => {}, add: async () => { writes++; return {} }, remove: async () => { writes++; return {} }, update: async () => { writes++; return {} }, application: async () => { writes++ } }
  const form = mount()
  await assert.rejects(form.handleSubmit([], () => {})({ rules: [{ attribute: "region_id", operator: "in", values: ["reg"] }] }), /101 targets/)
  assert.equal(writes, 0)
})
test("audience failure then retry retains new rule IDs and completed deletions without duplicates", async () => {
  let creates = 0, deletes = 0, saves = 0
  const draft: { rules: DraftRule[] } = { rules: [{ attribute: "region_id", operator: "in", values: ["reg"] }] }
  let removed = [{ id: "old", attribute: "currency_code", disguised: false }]
  globalThis.__offerRetry = {
    preflight: async () => {}, application: async () => {},
    add: async () => { creates++; return { created: [{ id: "created", attribute: "region_id", operator: "in", values: [{ value: "reg" }] }] } },
    remove: async () => { deletes++; return {} }, update: async () => ({}),
    save: async () => { if (++saves === 1) throw Error("Audience changed after preflight") },
  }
  const form = mount()
  const onCommit = ({ created, removed: ids }: RuleCommit) => {
    if (created) draft.rules = reconcileCreatedRules(draft.rules, created)
    if (ids) removed = removed.filter(rule => !ids.includes(rule.id))
  }
  await assert.rejects(form.handleSubmit(removed, onCommit)(draft), /Audience changed/)
  assert.equal(draft.rules[0].id, "created")
  assert.equal(removed.length, 0)
  draft.rules[0].values = ["reg", "reg2"]
  await form.handleSubmit(removed, onCommit)(draft)
  assert.equal(creates, 1); assert.equal(deletes, 1); assert.equal(saves, 2)
  assert.deepEqual(draft.rules[0].values, ["reg", "reg2"])
})
test("legacy personal group condition is preserved without update while other conditions remain editable", async () => {
  const updated: DraftRule[][] = [], deleted: string[][] = []
  globalThis.__offerRetry = { preflight: async () => {}, save: async () => {}, application: async () => {}, add: async () => ({}), remove: async value => { deleted.push(value.rule_ids); return {} }, update: async value => { updated.push(value.rules); return {} } }
  const form = mount()
  const legacy = { id: "legacy", attribute: "customer.groups.id", operator: "in", values: ["group"] }
  const native = { id: "native", attribute: "region_id", operator: "in", values: ["reg"] }
  await form.handleSubmit([], () => {})({ rules: [legacy, native] })
  assert.deepEqual(updated[0].map(rule => rule.id), ["native"])
  assert.equal(deleted.length, 0)
  await form.handleSubmit([{ ...legacy, disguised: false }], () => {})({ rules: [native] })
  assert.deepEqual(deleted, [["legacy"]])
})
test("created IDs reconcile by values instead of response order and keep the draft intact", () => {
  const draft: DraftRule[] = [{ attribute: "region_id", operator: "in", values: ["B", "A"] }, { attribute: "currency_code", operator: "in", values: ["eur"] }]
  const reconciled = reconcileCreatedRules(draft, [{ id: "currency", attribute: "currency_code", operator: "in", values: [{ value: "eur" }] }, { id: "region", attribute: "region_id", operator: "in", values: [{ value: "A" }, { value: "B" }] }])
  assert.deepEqual(reconciled.map(rule => rule.id), ["region", "currency"])
  assert.deepEqual(reconciled[0].values, ["B", "A"])
  assert.throws(() => reconcileCreatedRules(draft, []), /Reload before saving/)
})

for (const ruleType of ["buy-rules", "target-rules"]) test(`legacy condition stays read only in ${ruleType} while other rules update and explicit removal is retained`, async () => {
  const updated: DraftRule[][] = [], deleted: string[][] = []
  globalThis.__offerRetry = { preflight: async () => {}, save: async () => {}, application: async () => {}, add: async () => ({}), remove: async value => { deleted.push(value.rule_ids); return {} }, update: async value => { updated.push(value.rules); return {} } }
  const form = mount(ruleType)
  const legacy = { id: "legacy", attribute: "customer.groups.id", operator: "in", values: ["group"] }
  const native = { id: "native", attribute: "product_id", operator: "in", values: ["product"] }
  await form.handleSubmit([], () => {})({ rules: [legacy, native] })
  assert.deepEqual(updated[0].map(rule => rule.id), ["native"])
  assert.equal(deleted.length, 0)
  await form.handleSubmit([{ ...legacy, disguised: false }], () => {})({ rules: [native] })
  assert.deepEqual(deleted, [["legacy"]])
})
test("personal promotion rules keep the native editable Customer group update", async () => {
  const updated: DraftRule[][] = []
  globalThis.__offerRetry = { space: "b2c", preflight: async () => {}, save: async () => {}, application: async () => {}, add: async () => ({}), remove: async () => ({}), update: async value => { updated.push(value.rules); return {} } }
  const form = mount("target-rules")
  const legacy = { id: "legacy", attribute: "customer.groups.id", operator: "in", values: ["group"] }
  await form.handleSubmit([], () => {})({ rules: [legacy] })
  assert.deepEqual(updated[0].map(rule => rule.id), ["legacy"])
})

test("partial native batch projections refuse reconciliation without discarding results or mutating the draft", () => {
  const draft: DraftRule[] = [{ attribute: "region_id", operator: "in", values: ["reg"] }]
  const complete = { id: "created", attribute: "region_id", operator: "in", values: [{ value: "reg" }] }
  for (const partial of [
    { id: "created" },
    { id: "created", attribute: "region_id" },
    { id: "created", attribute: "region_id", operator: "in" },
    { ...complete, attribute: undefined },
    { ...complete, operator: undefined },
    { ...complete, values: undefined },
    { ...complete, values: [{ id: "value_id_without_value" }] },
    { ...complete, values: null },
    { ...complete, id: "" },
  ]) {
    assert.throws(() => reconcileCreatedRules(draft, [partial]), /Reload before saving/)
    assert.equal(draft[0].id, undefined)
    // One complete result cannot silently hide an incomplete extra result.
    assert.throws(() => reconcileCreatedRules(draft, [complete, partial]), /Reload before saving/)
  }
  assert.deepEqual(reconcileCreatedRules(draft, [complete]), [{ ...draft[0], id: "created" }])
  assert.deepEqual(draft, [{ attribute: "region_id", operator: "in", values: ["reg"] }])
})
