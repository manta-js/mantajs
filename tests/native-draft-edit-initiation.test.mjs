import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import vm from 'node:vm'
import { adaptNativeDraftEditInitiation } from '../scripts/native-draft-edit-initiation.mjs'
const original = await readFile(process.env.CORE_DRAFT_INPUT || new URL('../packages/core/src/admin/commerce/draft-source.mjs', import.meta.url), 'utf8')
const implementations = [
  ['native adapter', adaptNativeDraftEditInitiation(original)],
  ...await Promise.all([
    ['Core', '../packages/core/src/admin/commerce/screens.js'],
    ['Quotation', '../packages/quotation/src/admin/shared/commerce/screens.js'],
    ['Sales Proposals', '../packages/sales-proposals/src/admin/shared/commerce/screens.js'],
  ].map(async ([name, relative]) => [name, await readFile(new URL(relative, import.meta.url), 'utf8')]))
]
function nativeHookHarness(source) {
  const start = source.search(/\b(?:const|var) useInitiateOrderEdit = \(/)
  const end = source.indexOf('function convertNumber', start)
  assert.ok(start >= 0 && end > start)
  let current
  const effects = [], begins = []
  const context = vm.createContext({
    useRef: () => current.ref,
    useEffect: effect => effects.push(effect),
    useSpacePath: () => path => path,
    useNavigate: () => () => {},
    toast: {error() {}},
    useDraftOrderBeginEdit: id => ({mutateAsync: async () => { begins.push(id) }}),
  })
  const code = source.slice(start, end)
  for (const [symbol] of code.matchAll(/\b(useRef|useEffect|useSpacePath|useNavigate|useDraftOrderBeginEdit)\d*\b/g)) {
    context[symbol] = context[symbol.replace(/\d+$/, '')]
  }
  vm.runInContext(code+';globalThis.hook = useInitiateOrderEdit;', context)
  return {
    begins,
    async render(instance, preview) {
      current = instance
      context.hook({preview})
      effects.splice(0).forEach(effect => effect())
      await new Promise(resolve => setImmediate(resolve))
    },
  }
}
for (const [name, source] of implementations) {
test(name + ': saving an edit cannot reopen a new edit while its native drawer closes', async () => {
  const h = nativeHookHarness(source), instance = {ref:{current:false}}
  await h.render(instance, {id:'draft_A',version:1})
  await h.render(instance, {id:'draft_A',version:1,order_change:{status:'pending'}})
  await h.render(instance, {id:'draft_A',version:2})
  assert.deepEqual(h.begins, ['draft_A'])
})
test(name + ': a resumed pending edit is reused without reopening after confirmation', async () => {
  const h = nativeHookHarness(source), instance = {ref:{current:false}}
  await h.render(instance, {id:'draft_A',version:1,order_change:{status:'pending'}})
  await h.render(instance, {id:'draft_A',version:2})
  assert.deepEqual(h.begins, [])
})
test(name + ': an unloaded preview does not consume initiation and each modal owns its lifetime', async () => {
  const h = nativeHookHarness(source), a={ref:{current:false}}, b={ref:{current:false}}
  await h.render(a, undefined)
  await h.render(a, {id:'draft_A',version:1})
  await h.render(b, {id:'draft_B',version:1})
  await h.render(a, {id:'draft_A',version:2})
  assert.deepEqual(h.begins, ['draft_A','draft_B'])
})

test(name + ': the same modal component can move to a different draft without sharing its initiation', async () => {
  const h = nativeHookHarness(source), instance={ref:{current:false}}
  await h.render(instance, {id:'draft_A',version:1})
  await h.render(instance, {id:'draft_B',version:1})
  await h.render(instance, {id:'draft_B',version:2})
  assert.deepEqual(h.begins, ['draft_A','draft_B'])
})

}
