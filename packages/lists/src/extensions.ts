import type { B2BExtension } from '@mantajs/core/extensions';
import { getSettings,setSettings } from './lib/settings';
export function listsExtension():B2BExtension {
 return {id:'lists',storeRoutes:[{path:'/store/b2b/companies/:company_id/lists',methods:['GET','POST','DELETE'],prefix:true},{path:'/store/b2b/companies/:company_id/list-templates',methods:['GET'],prefix:true}],feature:{key:'lists',label:'Lists',isEnabled:async({container})=>(await getSettings(container)).enabled,setEnabled:async(enabled,{container})=>{await setSettings(container,{enabled});}}};
}
