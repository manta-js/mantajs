import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath,pathToFileURL } from "node:url";
import test from "node:test";
import { build,stop } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { adaptCoreOrders } from "../build/generation/adapt-core-orders.mts";
const require=createRequire(import.meta.url);
const dashboard=fileURLToPath(new URL("../../dashboard/src/",import.meta.url));
const file=path.join(dashboard,"routes/orders/order-detail/components/order-customer-section/order-customer-section.tsx");
const adapted=adaptCoreOrders(file,await readFile(file,"utf8"),"/core");
const permissions=path.join(dashboard,"providers/permissions-provider/index.ts");
// Actual native PermissionGuard + PermissionsProvider. Only presentation leaves
// are fixtures, so this catches accidental default ANY instead of required ALL.
const built=await build({stdin:{contents:`export {OrderCustomerSection} from 'adapted-section';export {PermissionsProvider} from ${JSON.stringify(permissions)};`,resolveDir:dashboard,loader:"tsx"},bundle:true,write:false,format:"esm",platform:"node",jsx:"automatic",plugins:[{name:"native-permission-render",setup(builder){
 builder.onResolve({filter:/^file:\/\//},args=>({path:args.path,external:true}));
 builder.onResolve({filter:/^(react(?:\/jsx-runtime)?|@medusajs\/ui|@medusajs\/icons)$/},args=>({path:pathToFileURL(require.resolve(args.path)).href,external:true}));
 builder.onResolve({filter:/^adapted-section$/},()=>({path:"section",namespace:"adapted"}));
 builder.onLoad({filter:/.*/,namespace:"adapted"},()=>({contents:adapted,loader:"tsx",resolveDir:path.dirname(file)}));
 builder.onResolve({filter:/\/providers\/permissions-provider\/index\.ts$/,namespace:"boundary"},args=>({path:args.path,namespace:"file"}));
 builder.onResolve({filter:/^@medusajs\/dashboard\/hooks$/},()=>({path:"actual-permission-hooks",namespace:"boundary"}));
 builder.onResolve({filter:/react-i18next$|components\/common\/(customer-info|action-menu)$|order-company-identity\.tsx$/},args=>({path:args.path,namespace:"boundary"}));
 builder.onLoad({filter:/.*/,namespace:"boundary"},args=>({loader:"jsx",resolveDir:dashboard,contents:args.path==="actual-permission-hooks"?`export {usePermissions} from ${JSON.stringify(permissions)};`:args.path==="react-i18next"?"export const useTranslation=()=>({t:key=>key});":args.path.endsWith("customer-info")?"export const CustomerInfo={Addresses:()=> <div data-private-address='true'>Private address</div>};":args.path.endsWith("action-menu")?"export const ActionMenu=()=>null;":"export const OrderCompanyIdentity=()=> <div>Company identity</div>;"}));
}}]});stop();
const loaded=await import("data:text/javascript;base64,"+Buffer.from(built.outputFiles[0].text).toString("base64"));
for(const granted of [[],["customer:read"],["customer_address:read"],["customer:read","customer_address:read"]])test(`Order address boundary with ${granted.join("+")||"no Customer rights"}`,()=>{
 const html=renderToStaticMarkup(React.createElement(loaded.PermissionsProvider,{policy:{permissions:granted,roles:[],covered_roles:[]},isRbacEnabled:true},React.createElement(loaded.OrderCustomerSection,{order:{id:"order"}})));
 assert.equal(html.includes('data-private-address="true"'),granted.length===2);
 assert.ok(html.includes("Company identity"));
});
