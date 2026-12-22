import assert from "node:assert/strict"
import test from "node:test"
import {createRequire} from "node:module"
import i18next from "i18next"

const {default:resources}=createRequire(import.meta.url)("../src/admin/i18n/index.ts")
function inventory(dictionary:Record<string,unknown>,prefix=""):Record<string,string[]> {
  const keys: Record<string,string[]>={}
  for(const [name,value] of Object.entries(dictionary)){
    const path=prefix+name
    if(typeof value==="string"){
      assert.ok(value.trim(),path)
      keys[path]=(value.match(/{{[^}]+}}/g)||[]).sort()
    }else Object.assign(keys,inventory(value as Record<string,unknown>,path+"."))
  }
  return keys
}
test("Core keeps all 35 Medusa catalogs and interpolation variables in sync",()=>{
  const pluralConfig=createRequire(import.meta.url)("../../dashboard/src/i18n/plural-config.json")
  function expected(base: Record<string,string[]>, code: string) {
    const keys = { ...base }
    const forms = pluralConfig[code] as string[]
    assert.ok(forms, code)
    for (const [key, values] of Object.entries(base)) {
      if (!key.endsWith("_other")) continue
      for (const form of forms) {
        const name = key.slice(0, -6) + "_" + form
        keys[name] ??= values
      }
    }
    return keys
  }
  const base=inventory(resources.en)
  assert.equal(Object.keys(resources).length,35)
  for(const [code,locale] of Object.entries(resources)) assert.deepEqual(inventory(locale as Record<string,unknown>),expected(base,code),code)
})
test("a merchant can override Core payments in Persian and fall back to English for an unsupported locale",async()=>{
  const i=i18next.createInstance()
  await i.init({resources:structuredClone(resources),lng:"fa",fallbackLng:"en"})
  i.addResource("fa","translation","b2b.payments.payments","پرداخت‌ها")
  assert.equal(i.t("b2b.payments.payments"),"پرداخت‌ها")
  assert.equal(i.t("b2b.payments.refunded"),"بازپرداخت‌شده")
  await i.changeLanguage("zz")
  assert.equal(i.t("b2b.payments.refunded"),"Refunded")
  await i.changeLanguage("fr")
  assert.equal(i.t("b2b.payments.refunded"),"Remboursé")
})
