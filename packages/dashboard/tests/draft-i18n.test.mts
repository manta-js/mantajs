import { test } from "node:test"
import assert from "node:assert/strict"
import {readFileSync} from "node:fs"
import i18next from "i18next"
import {localizeDraft} from "../scripts/localize-draft.mts"

const read = (file:string) => readFileSync(new URL("../"+file,import.meta.url),"utf8")
const translations = (lang:string) => ({translation:{
  ...JSON.parse(read("src/i18n/translations/"+lang+".json")),
  ...(["en","fr"].includes(lang) ? {mantaDraft:JSON.parse(read("src/i18n/draft-"+lang+".json"))} : JSON.parse(read("src/i18n/manta/"+lang+".json")))
}})
const resources = {en:translations("en"),fr:translations("fr"),fa:translations("fa")}

test("all reviewed Draft labels use populated EN/FR keys and compatible variables",async()=>{
  const i=i18next.createInstance()
  await i.init({lng:"en",fallbackLng:false,resources})
  const keys = Object.values(JSON.parse(read("scripts/draft-labels.json"))) as string[]
  const en=resources.en.translation.mantaDraft
  const fr=resources.fr.translation.mantaDraft
  assert.deepEqual(Object.keys(en).sort(),Object.keys(fr).sort())
  for(const key of [...keys,...Object.keys(en).map(key=>"mantaDraft."+key)]) {
    const values=["en","fr"].map(lang=>i.getResource(lang,"translation",key))
    for (const value of values) assert.ok(typeof value==="string"&&value.trim(),key)
    const variables=values.map(value=>(value.match(/{{[^}]+}}/g)||[]).sort())
    assert.deepEqual(variables[0],variables[1],key)
  }
  assert.equal(i.t("orders.payment.markAsPaid",{lng:"fr"}),"Marquer comme payé")
  assert.equal(i.t("mantaDraft.items",{lng:"fr",count:2}),"2 articles")
  await i.changeLanguage("fa")
  assert.equal(i.dir(),"rtl")
  assert.equal(i.t("fields.summary"),"خلاصه")
  assert.ok(i.exists("orders.payment.markAsPaid"))
  assert.equal(i.t("mantaDraft.editItems"),"ویرایش اقلام")
})

test("Draft generator keeps data and hotkeys intact, while translating visible actions",()=>{
  const source=localizeDraft(read("src/extensions/draft-order/admin.mjs"))
  assert.match(source,/t\("fields.summary"/)
  assert.match(source,/t\("draftOrders.items.edit"/)
  assert.match(source,/t\("fields.subtotal"/)
  assert.match(source,/t\("orders.activity.showMoreActivities"/)
  assert.match(source,/getFullDate, getRelativeDate.*useDate\(\)/)
  assert.doesNotMatch(source,/var LOCALE = enUS|children: "(Summary|Subtotal|Billing address|Shipping address|Save|Cancel)"/)
  for(const key of ["orders.onDateFromSalesChannel","json.numberOfKeys","draftOrders.activity.${type}.addedCount","draftOrders.activity.${type}.removedCount"]) assert.ok(source.includes(key),key)
  assert.doesNotMatch(source,/ from \$\{order\.sales_channel|, " keys"\]|const getText = \(count, singular, plural\)/)
  assert.doesNotMatch(source,/itemCount === 1 |const symbol = getNativeSymbol\(currencyCode\)/)
  assert.match(source,/getStylizedAmount = .*NumberFormat\(draftLocale/)
  assert.match(source,/event.key === "Enter"/)
  assert.match(source,/label: getCountryDisplayName\(country\)/)
})

test("Manta dashboard keys and variables match across all 35 Medusa catalogs",()=>{
  function inventory(value:Record<string,unknown>, prefix="", result:Record<string,string[]>={}) {
    for(const [name,entry] of Object.entries(value)){
      const key=prefix+name
      if(typeof entry==="string"){
        assert.ok(entry.trim(),key)
        result[key]=(entry.match(/{{[^}]+}}/g)||[]).sort()
      }else inventory(entry as Record<string,unknown>,key+".",result)
    }
    return result
  }
  const pluralConfig=JSON.parse(read("src/i18n/plural-config.json"))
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
  const codes = Object.keys(pluralConfig)
  assert.equal(codes.length,35)
  for(const code of codes){
    const catalog=translations(code).translation
    for(const name of ["b2b","mantaAdmin","mantaDraft"]){
      assert.deepEqual(inventory(catalog[name]),expected(inventory(resources.en.translation[name]),code),code+" "+name)
    }
  }
})

test("the dashboard localizes table tools and accessible labels",()=>{
  for(const [path,key] of [
    ["components/table/view-selector/view-selector","mantaAdmin.personalViews"],
    ["components/inputs/combobox/combobox","mantaAdmin.clearSelection"],
    ["routes/translations/settings/settings","translations.settings.header"],
    ["components/utilities/error-boundary/error-boundary","mantaAdmin.copyError"],
  ]){
    assert.ok(read("src/"+path+".tsx").includes('t("'+key+'")'),key)
    for(const {translation} of [resources.en,resources.fr]){
      assert.ok(key.split(".").reduce<unknown>((o,k)=>(o as Record<string,unknown>)[k],translation),key)
    }
  }
})
