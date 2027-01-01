import assert from "node:assert/strict"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath,pathToFileURL } from "node:url"
import test from "node:test"
import { build,stop } from "esbuild"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { record,callable } from "./helpers.mts"

type Fixture={type:"usage"|"spend";value:number|null;props?:Record<string,unknown>;changes:unknown[]}
declare global {var __campaignBudgetInput:Fixture}
const require=createRequire(import.meta.url),root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../src")
const url=(specifier:string)=>pathToFileURL(require.resolve(specifier)).href
const result=await build({entryPoints:[path.join(root,"routes/campaigns/common/components/create-campaign-form-fields/create-campaign-form-fields.tsx")],bundle:true,write:false,format:"esm",platform:"node",jsx:"automatic",plugins:[{name:"campaign-boundaries",setup(builder){
 builder.onResolve({filter:/^file:\/\//},args=>({path:args.path,external:true}))
 builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|@medusajs\/icons)$/},args=>({path:url(args.path),external:true}))
 builder.onResolve({filter:/^@medusajs\/ui$|^react-hook-form$|^react-i18next$|components\/common\/form$|components\/inputs\/combobox$|hooks\/api\/store$|hooks\/use-document-direction$/},args=>({path:args.path,namespace:"boundary"}))
 builder.onLoad({filter:/.*/,namespace:"boundary"},args=>{
  const react=`import React from ${JSON.stringify(url("react"))};`,f="globalThis.__campaignBudgetInput"
  return {loader:"js",contents:args.path==="react-hook-form"?`export const useWatch=({name})=>name.endsWith('budget.type')?${f}.type:name.endsWith('currency_code')?'eur':undefined;`
  :args.path==="react-i18next"?"export const useTranslation=()=>({t:key=>key,i18n:{language:\"en\"}});"
  :args.path==="@medusajs/ui"?`${react} import {Input as NativeInput,CurrencyInput as NativeCurrency} from ${JSON.stringify(url("@medusajs/ui"))}; export {DatePicker,Heading,RadioGroup,Select,Text,Textarea} from ${JSON.stringify(url("@medusajs/ui"))}; export const Input=React.forwardRef((props,ref)=>{${f}.props=props;return React.createElement(NativeInput,{...props,ref})}); export const CurrencyInput=React.forwardRef((props,ref)=>{${f}.props=props;return React.createElement(NativeCurrency,{...props,ref})});`
  :args.path.endsWith("common/form")?`${react} const Div=({children})=>React.createElement('div',null,children);export const Form={Item:Div,Control:Div,Label:Div,ErrorMessage:()=>null,Field:({name,render})=>name.endsWith('budget.limit')?render({field:{name,value:${f}.value,onChange(value){${f}.changes.push(value)}}}):null};`
  :args.path.endsWith("inputs/combobox")?"export const Combobox=()=>{throw Error('Only the budget limit is under test')};"
  :args.path.endsWith("document-direction")?"export const useDocumentDirection=()=> 'ltr';"
  :"export const useStore=()=>({store:{supported_currencies:[{currency_code:'eur'}]}});"}
 })
}}]})
stop()
const loaded=record(await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`));callable(loaded.CreateCampaignFormFields)
const Fields=loaded.CreateCampaignFormFields as React.ComponentType<{form:unknown}>
function render(type:"usage"|"spend",value:number|null){
 globalThis.__campaignBudgetInput={type,value,changes:[]}
 const errors:string[]=[],previous=console.error;console.error=(...args:unknown[])=>{errors.push(args.map(String).join(" "))}
 let html:string
 try{html=renderToStaticMarkup(React.createElement(Fields,{form:{control:{},getValues:()=>({}),setValue(){throw Error('SSR does not execute reset effects')}}}))}finally{console.error=previous}
 assert.ok(globalThis.__campaignBudgetInput.props)
 return{html,errors,props:globalThis.__campaignBudgetInput.props}
}
for(const type of ["usage","spend"] as const)test(`empty ${type} budget displays an empty native input and preserves its form state`,()=>{
 const {html,errors,props}=render(type,null)
 assert.deepEqual(errors,[]);assert.equal(props.value,"");assert.equal(globalThis.__campaignBudgetInput.value,null);assert.match(html,/<input\b/)
 if(type==="usage"){
  callable(props.onChange);const change=props.onChange as (event:{target:{value:string}})=>void
  change({target:{value:""}});change({target:{value:"0"}});change({target:{value:"12"}})
  assert.deepEqual(globalThis.__campaignBudgetInput.changes,[null,0,12])
 }else{
  callable(props.onValueChange);const change=props.onValueChange as (value:string)=>void
  change("");change("0");change("12")
  assert.deepEqual(globalThis.__campaignBudgetInput.changes,["",0,12])
 }
 assert.equal(render(type,0).props.value,0,"zero is not an empty budget")
})
