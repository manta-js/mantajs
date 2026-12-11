import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import { coreTranslations } from "../src/admin/i18n/core-translations";
const require = createRequire(import.meta.url);
const i18next = require("i18next");
declare global { var __coreQuestionI18n: { t: (...args: any[]) => string }; }
// Only the host's instance lookup is a boundary. The product label helper and
// authored dictionaries run with a real i18next instance and real interpolation.
const result = await build({
 entryPoints: [fileURLToPath(new URL("../src/admin/i18n/core-labels.ts",import.meta.url))],
 bundle:true,write:false,platform:"node",format:"esm",
 plugins:[{name:"host-i18n-instance",setup(builder){
  builder.onResolve({filter:/^react-i18next$/},()=>({path:"host",namespace:"boundary"}));
  builder.onLoad({filter:/.*/,namespace:"boundary"},()=>({loader:"js",contents:"export const getI18n=()=>globalThis.__coreQuestionI18n;export const useTranslation=()=>({});"}));
 }}],
});
const labels=await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`);stop();
const pairs = [
 ["Renew invitation", "Renouveler l’invitation"],
 ["Revoke invitation", "Révoquer l’invitation"],
 ["Grant company access", "Accorder l’accès entreprise"],
 ["Reject access request", "Refuser la demande d’accès"],
 ["Delete shipping address", "Supprimer l’adresse de livraison"],
 ["Remove buyer", "Retirer l’acheteur"],
 ["Suspend company", "Suspendre l’entreprise"],
 ["Activate company", "Activer l’entreprise"],
] as const;
for(const language of ["en","fr"] as const) test(`action buttons and confirmation questions stay distinct in ${language}`,async()=>{
 const instance=i18next.createInstance();
 await instance.init({lng:language,fallbackLng:false,resources:{[language]:{translation:{b2b:{core:coreTranslations[language]}}}}});
 globalThis.__coreQuestionI18n=instance;
 for(const [english,french] of pairs){
  const action=language==="en"?english:french;
  const question=language==="en"?`${english}?`:`${french} ?`;
  assert.equal(labels.coreLabel(english),action);
  assert.equal(labels.coreLabel(`${english}?`),question);
  assert.notEqual(labels.coreLabelKey(english),labels.coreLabelKey(`${english}?`));
  assert.equal(labels.coreLabelKey(`${english}?  `),labels.coreLabelKey(`${english}?`));
  assert.ok(!labels.coreLabel(english).endsWith("?"));
 }
 assert.equal(labels.coreLabel("Revoke"),language==="en"?"Revoke":"Révoquer");
});
test("question dictionaries cannot overwrite non-question actions",()=>{
 for(const language of ["en","fr"] as const){
  for(const [key,value] of Object.entries(coreTranslations[language])){
   if(value.trimEnd().endsWith("?"))assert.ok(key.endsWith("_question"),`${language}:${key}`);
  }
 }
});
