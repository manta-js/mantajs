import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const ts=createRequire(import.meta.url)('typescript');
const source=ts.createSourceFile('recipe.mjs',readFileSync(new URL('./integration/admin-commercial-journeys.mjs',import.meta.url),'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
function actual(name,dependencies){
 let found;
 function visit(node){if(ts.isVariableDeclaration(node)&&node.name.getText(source)===name) found=node.initializer;ts.forEachChild(node,visit);}
 visit(source);assert.ok(found,`Actual ${name} helper exists`);
 return new Function(...Object.keys(dependencies),`return (${found.getText(source)});`)(...Object.values(dependencies));
}
for(const name of ['commit','captureSave']) test(`actual ${name} handles both action failure and subsequent response rejection`,async()=>{
 const actionError=new Error('Disabled native confirmation');
 const page={waitForResponse:()=>new Promise((resolve,reject)=>setTimeout(()=>reject(new Error('No mutation arrived')),15))};
 const helper=actual(name,{page,assert});
 const action=()=>{throw actionError;};
 await assert.rejects(name==='commit'?helper(action):helper('promotions',action),error=>error===actionError);
 // The response can reject after the helper has returned. node:test treats an
 // unhandled rejection here as a failure, even though the action was caught.
 await new Promise(resolve=>setTimeout(resolve,30));
});
for(const verificationPresent of [true,false]) test(`actual delete helper ${verificationPresent?'fills native promotion verification':'preserves unverified native deletion'}`,async()=>{
 const events=[];
 const entity={code:'ACTUAL-PROMO-CODE'};
 const confirm={async waitFor(){events.push('enabled');},async click(){events.push('delete');}};
 const dialog={async waitFor(){},locator(selector){assert.equal(selector,'input#verificationText');return {async count(){return Number(verificationPresent);},async fill(value){assert.equal(value,entity.code);events.push('verified');}};},getByRole(role,options){assert.equal(role,'button');assert.equal(options.disabled,false);return confirm;}};
 const actions={first(){return this;},async waitFor(){},async count(){return 1;},async click(){}};
 const heading={async waitFor(){},locator(){return {locator(){return actions;}};}};
 const page={getByRole(role){if(role==='heading')return heading;if(role==='menuitem')return {async click(){}};if(role==='alertdialog')return dialog;throw new Error(role);},async waitForURL(){events.push('exited');},request:{async get(){return {status:()=>404};}}};
 const helper=actual('deleteGeneral',{requireId:assert.ok,goto:async()=>{},persisted:async()=>entity,page,assert,commit:async(action,method)=>{assert.equal(method,'DELETE');await action();},base:'http://fixture'});
 assert.deepEqual(await helper('promotions','promo_A'),{id:'promo_A',read_status:404,exited_detail:true});
 assert.deepEqual(events,verificationPresent?['verified','enabled','delete','exited']:['enabled','delete','exited']);
});
