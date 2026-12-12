import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { coreTranslations } from "../src/admin/i18n/core-translations.ts";
const require = createRequire(import.meta.url);
const i18next = require("i18next");
declare global { var __companyCopy: { storeRead: boolean; calls: (string | null)[]; i18n: any }; }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const result = await build({
 stdin: { contents: `export {CurrencySelect} from ${JSON.stringify(path.join(root,"src/admin/components/currency-select.tsx"))}; export {AddressForm} from ${JSON.stringify(path.join(root,"src/admin/components/address-form.tsx"))}; export {date,money} from ${JSON.stringify(path.join(root,"src/admin/lib/api.ts"))};`,loader:"tsx",resolveDir:root },
 bundle:true,write:false,platform:"node",format:"esm",jsx:"automatic",mainFields:["module","main"],
 plugins:[{name:"copy-resource-boundaries",setup(builder){
  builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|@medusajs\/(?:ui|icons))$/}, args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));
  builder.onResolve({filter:/^@medusajs\/dashboard\/hooks$/},()=>({path:"permissions",namespace:"boundary"}));
  builder.onResolve({filter:/^@medusajs\/dashboard\/components$/},()=>({path:"native-country",namespace:"boundary"}));
  builder.onResolve({filter:/^react-i18next$/},()=>({path:"translation",namespace:"boundary"}));
  builder.onResolve({filter:/lib\/api$/},()=>({path:"resource",namespace:"boundary"}));
  builder.onLoad({filter:/.*/,namespace:"boundary"},args=>({loader:"tsx",contents:
   args.path==="permissions" ? 'export const usePermissions=()=>({hasPermission: permission=>{if(permission!=="store:read")throw Error("Unexpected permission");return globalThis.__companyCopy.storeRead;}});'
   : args.path==="native-country" ? 'export const CountrySelect=()=>null;'
   : args.path==="translation" ? 'export const getI18n=()=>globalThis.__companyCopy.i18n;export const useTranslation=()=>({t:globalThis.__companyCopy.i18n.t.bind(globalThis.__companyCopy.i18n)});'
   : 'export const useResource=path=>{globalThis.__companyCopy.calls.push(path);return {data:path?{stores:[{supported_currencies:[{currency_code:"eur"}]}]}:null,loading:false};};'
  }));
 }}],
});
const loaded=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));stop();
// Keep an explicitly initialized instance, not the global host of other tests.
const translation = i18next.createInstance();
await translation.init({
  lng: "fr", fallbackLng: "en", interpolation: { escapeValue: false },
  resources: {
    en: { translation: { b2b: { core: coreTranslations.en } } },
    fr: { translation: { b2b: { core: coreTranslations.fr } } },
  },
});
test("Company mutation roles without Store read can supply the native three-letter currency without a forbidden Store request",()=>{
 globalThis.__companyCopy={storeRead:false,calls:[],i18n:translation};
 const html=renderToStaticMarkup(React.createElement(loaded.CurrencySelect,{id:"currency",value:"eur",onChange(){}}));
 assert.ok(html.includes('value="eur"'));assert.match(html,/maxlength="3"/i);assert.ok(html.includes('Devise'));assert.ok(html.includes('code de devise à trois lettres'));
 assert.deepEqual(globalThis.__companyCopy.calls,[null]);
});
test("Company address form translates authored labels and preserves supplied Company data",()=>{
 globalThis.__companyCopy={storeRead:true,calls:[],i18n:translation};
 const html=renderToStaticMarkup(React.createElement(loaded.AddressForm,{value:{company:"Buyer & Company",country_code:"fr"},onChange(){}}));
 for(const label of ["Nom de l’adresse","Prénom","Nom de famille","Code postal","facultatif"])assert.ok(html.includes(label),label);
 assert.ok(html.includes('value="Buyer &amp; Company"'));assert.ok(!html.includes('First name'));
});
test("Company authored copy has a French entry for every English key",()=>{
 assert.deepEqual(Object.keys(coreTranslations.en).sort(),Object.keys(coreTranslations.fr).sort());
 for(const value of Object.values(coreTranslations.fr)) assert.ok(value.trim());
});

test("Core date and money use the host locale with a stable English fallback",()=>{
 globalThis.__companyCopy={storeRead:false,calls:[],i18n:translation};
 const value="2026-12-11T00:00:00Z";
 assert.equal(loaded.date(value),new Intl.DateTimeFormat("fr",{month:"short",day:"numeric",year:"numeric"}).format(new Date(value)));
 assert.equal(loaded.money(1234.5,"eur"),new Intl.NumberFormat("fr",{style:"currency",currency:"eur"}).format(1234.5));
 const previous=translation.language;
 try {
  translation.language="invalid locale";
  assert.equal(loaded.money(1234.5,"eur"),new Intl.NumberFormat("en",{style:"currency",currency:"eur"}).format(1234.5));
  assert.equal(loaded.date(value),new Intl.DateTimeFormat("en",{month:"short",day:"numeric",year:"numeric"}).format(new Date(value)));
 } finally {translation.language=previous;}
});
