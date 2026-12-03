// Real component/browser regression, independent of merchant backend journeys.
// Args: immutable-before-directory (core.tsx/dashboard.tsx, or '-') evidence-dir.
// Both component sources, Ariakit, Medusa FocusModal, React and i18n are real.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {build,stop} from 'esbuild'
// Test-only producer selection for isolated integration tooling; no product option.
const root=path.resolve(process.env.SUITE_PRODUCER_SOURCE_ROOT||path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..'))
const require=createRequire(path.join(root,'package.json'))
const {chromium}=createRequire(process.env.SUITE_PLAYWRIGHT_PACKAGE||path.join(root,'package.json'))('@playwright/test')
const [beforeDir,out,cssFile]=process.argv.slice(2);assert.ok(beforeDir&&out&&cssFile,'Args: before-dir-or-dash evidence-dir qualified-admin-css');const qualifiedCSS=readFileSync(cssFile)
mkdirSync(out,{recursive:true})
const receipt={css:{path:cssFile,sha256:createHash('sha256').update(qualifiedCSS).digest('hex')},scope:'Real component browser tests; no merchant backend workflow claim',source_root:root,sources:{},cases:[],console:[],pageerrors:[]}
const components={core:path.join(root,'packages/core/src/admin/components/native-combobox.tsx'),dashboard:path.join(root,'packages/dashboard/src/components/inputs/combobox/combobox.tsx')}
let servedBundle=''
const server=createServer((req,res)=>{if(req.url==='/bundle.js'){res.setHeader('content-type','application/javascript');res.end(servedBundle);return}if(req.url==='/qualified.css'){res.setHeader('content-type','text/css');res.end(qualifiedCSS);return}res.setHeader('content-type','text/html');res.end('<!doctype html><html><head><link rel="stylesheet" href="/qualified.css"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>')})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const origin=`http://127.0.0.1:${server.address().port}`
const browser=await chromium.launch({executablePath:process.env.SUITE_CHROMIUM,args:['--no-sandbox']})
const phases=beforeDir==='-'?['after']:['before','after']
async function bundle(component,phase){
 const filename=components[component],source=readFileSync(phase==='before'?path.join(beforeDir,component+'.tsx'):filename,'utf8')
 receipt.sources[phase+':'+component]=createHash('sha256').update(source).digest('hex')
 const code=`import React,{useState} from 'react';import{createRoot}from'react-dom/client';import{FocusModal}from'@medusajs/ui';import i18n from'i18next';import{initReactI18next}from'react-i18next';import{Combobox}from${JSON.stringify(filename)};
 i18n.use(initReactI18next).init({lng:'en',resources:{en:{translation:{general:{selected:'Selected'}}}},initImmediate:false});
 const options=[{value:'alpha',label:'Alpha'},{value:'beta',label:'Beta'},{value:'gamma',label:'Gamma'}];
 function App(){const mode=new URL(location.href).searchParams.get('mode');const multi=mode==='chips';const[value,setValue]=useState(multi?['alpha','beta']:'');return <FocusModal open onOpenChange={()=>{}}><FocusModal.Content onEscapeKeyDown={e=>e.preventDefault()}><FocusModal.Header><FocusModal.Title>Combobox component probe</FocusModal.Title></FocusModal.Header><FocusModal.Body className="p-8 flex flex-col gap-6"><button type="button">Focus anchor</button><label htmlFor="probe-field">Probe field</label><Combobox id="probe-field" name="probe" value={value} onChange={v=>setValue(v??(multi?[]:''))} options={options} forceHideInput={mode==='static'} displayMode={multi?'chips':'count'} allowClear/><output id="selection">{JSON.stringify(value)}</output></FocusModal.Body></FocusModal.Content></FocusModal>};createRoot(document.getElementById('root')).render(<App/>);`
 const result=await build({stdin:{contents:code,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},logLevel:'silent',plugins:[{name:'immutable-before-source',setup(b){b.onLoad({filter:/combobox\.tsx$/},args=>args.path===filename?{contents:source,loader:'tsx',resolveDir:path.dirname(filename)}:undefined)}}]})
 return result.outputFiles[0].text
}
async function snapshot(page,prefix){writeFileSync(path.join(out,prefix+'.dom.html'),await page.content());writeFileSync(path.join(out,prefix+'.aria.yml'),await page.locator('body').ariaSnapshot());await page.screenshot({path:path.join(out,prefix+'.png'),fullPage:true})}
const checks=[
 {name:'static-disclosure',mode:'static',run:async(page,input,disclosure,record)=>{
  await page.getByRole('button',{name:'Focus anchor',exact:true}).click();await disclosure.click();record.step='initial-disclosure-open';
  await page.getByRole('option',{name:'Alpha',exact:true}).waitFor();record.step='initial-option-selection';await page.getByRole('option',{name:'Alpha',exact:true}).click();assert.equal(await page.locator('#selection').textContent(),'"alpha"');
  await page.getByRole('button',{name:'Focus anchor',exact:true}).click();await disclosure.click();await page.getByRole('option',{name:'Beta',exact:true}).waitFor();await disclosure.click();await page.getByRole('listbox').waitFor({state:'hidden'});
 }},
 {name:'searchable-input',mode:'searchable',run:async(page,input)=>{
  await input.click();await input.fill('Bet');await page.getByRole('option',{name:'Beta',exact:true}).click();assert.equal(await page.locator('#selection').textContent(),'"beta"');
 }},
 {name:'keyboard-reopen',mode:'searchable',run:async(page,input)=>{
  await page.getByRole('button',{name:'Focus anchor',exact:true}).click();await page.keyboard.press('Tab');assert.equal(await input.evaluate(el=>document.activeElement===el),true);
  await input.press('ArrowDown');await page.getByRole('option',{name:'Alpha',exact:true}).waitFor();await input.press('Escape');await page.getByRole('listbox').waitFor({state:'hidden'});
  await input.press('ArrowDown');await page.getByRole('option',{name:'Alpha',exact:true}).waitFor();await input.press('ArrowDown');await page.waitForFunction(()=>!!document.querySelector('[role=combobox]')?.getAttribute('aria-activedescendant'));const active=await input.getAttribute('aria-activedescendant');assert.ok(active,'ArrowDown must activate a real option');const label=await page.locator(`[id="${active}"]`).textContent();assert.ok(['Alpha','Beta','Gamma'].includes(label));await input.press('Enter');assert.equal(await page.locator('#selection').textContent(),JSON.stringify(label.toLowerCase()));
 }},
 {name:'chips-remove-and-disclosure',mode:'chips',run:async(page,input,disclosure)=>{
  await page.getByText('Alpha',{exact:true}).locator('xpath=..').getByRole('button').click();assert.equal(await page.locator('#selection').textContent(),'["beta"]');
  await page.getByRole('button',{name:'Focus anchor',exact:true}).click();await disclosure.click();await page.getByRole('option',{name:'Gamma',exact:true}).click();assert.equal(await page.locator('#selection').textContent(),'["beta","gamma"]');
 }},
]
try{
 for(const phase of phases)for(const component of Object.keys(components)){
  servedBundle=await bundle(component,phase)
  for(const check of checks){
   const record={phase,component,name:check.name,status:'running'};receipt.cases.push(record)
   const page=await browser.newPage({viewport:{width:1100,height:800}});page.setDefaultTimeout(2500)
   await page.addInitScript(()=>{
    window.__comboboxEvents=[]
    const describe=el=>el instanceof Element?{tag:el.tagName,id:el.id,role:el.getAttribute('role'),expanded:el.getAttribute('aria-expanded'),activeId:el.getAttribute('aria-activedescendant'),controls:el.getAttribute('aria-controls'),value:el.value,text:el.textContent?.slice(0,70)}:null
    const record=(type,target,extra={})=>{if(window.__comboboxEvents.length<5000)window.__comboboxEvents.push({time:performance.now(),type,target:describe(target),active:describe(document.activeElement),...extra})}
    for(const type of ['pointerdown','mousedown','focusin','focusout','pointerup','mouseup','click','keydown','keyup','input','change'])document.addEventListener(type,e=>{record(type,e.target,{key:e.key});queueMicrotask(()=>record(type+':microtask',e.target,{key:e.key,prevented:e.defaultPrevented}));requestAnimationFrame(()=>record(type+':frame',e.target,{key:e.key}))},true)
    const observe=()=>new MutationObserver(records=>{for(const r of records)if(r.target.matches?.('[role=combobox],[role=listbox],button[aria-controls]'))record('attribute:'+r.attributeName,r.target,{oldValue:r.oldValue,newValue:r.target.getAttribute(r.attributeName)})}).observe(document.documentElement,{subtree:true,attributes:true,attributeOldValue:true,attributeFilter:['aria-expanded','aria-activedescendant','hidden','data-active-item']})
    if(document.documentElement)observe();else document.addEventListener('DOMContentLoaded',observe,{once:true})
   })
   page.on('console',m=>{if(m.type()==='error')receipt.console.push({phase,component,name:check.name,text:m.text()})});page.on('pageerror',e=>receipt.pageerrors.push({phase,component,name:check.name,error:e.message}))
   try{
    await page.goto(origin+'/?mode='+check.mode);const input=page.getByRole('combobox');await input.waitFor();await page.waitForFunction(()=>document.querySelector('[role=combobox]')?.getAttribute('aria-controls'));const controls=await input.getAttribute('aria-controls');assert.ok(controls)
    const disclosure=page.locator(`button[aria-controls="${controls}"]`);assert.equal(await disclosure.count(),1)
    await snapshot(page,`${phase}-${component}-${check.name}-before`);await check.run(page,input,disclosure,record);record.status='passed'
   }catch(error){record.status='failed';record.error={message:error.message,stack:error.stack}}
   finally{record.final_selection=await page.locator('#selection').textContent();record.final_option_visible=await page.getByRole('option',{name:'Alpha',exact:true,includeHidden:true}).isVisible();record.events=await page.evaluate(()=>window.__comboboxEvents||[]);record.final_state=await page.locator('[role=combobox]').evaluateAll(nodes=>nodes.map(el=>({expanded:el.getAttribute('aria-expanded'),value:el.value})));await snapshot(page,`${phase}-${component}-${check.name}-${record.status}`);await page.close()}
  }
 }
 const after=receipt.cases.filter(row=>row.phase==='after');assert.ok(after.length===8&&after.every(row=>row.status==='passed'),'All eight after component/browser checks must pass')
 if(beforeDir!=='-')for(const component of Object.keys(components)){
  const red=receipt.cases.find(row=>row.phase==='before'&&row.component===component&&row.name==='static-disclosure')
  assert.equal(red.status,'failed','Immutable before component must reproduce disclosure failure')
  assert.ok(['initial-disclosure-open','initial-option-selection'].includes(red.step),'Red must be the popup closing before its initial selection completes')
  assert.equal(red.final_state[0].expanded,'false','Before popup must close after the disclosure gesture')
  assert.equal(red.final_selection,'""','The failed disclosure gesture must leave selection unchanged')
  assert.equal(red.final_option_visible,false,'The baseline option must be hidden after the popup closes')
  assert.ok(red.events.some(e=>e.type==='focusin'&&e.target.role==='combobox'),'The baseline disclosure must actually focus the native input')
  assert.ok(red.events.some(e=>e.type==='click'),'The baseline must contain the real pointer click')
  assert.ok(red.events.some(e=>e.type==='attribute:aria-expanded'&&e.oldValue==='false'&&e.newValue==='true'),'Baseline events must show the focus-triggered opening')
  assert.ok(red.events.some(e=>e.type==='attribute:aria-expanded'&&e.oldValue==='true'&&e.newValue==='false'),'Baseline events must show the subsequent closing')
 }
 assert.deepEqual(receipt.pageerrors,[],'No unhandled browser errors');receipt.status='passed'
}catch(error){receipt.status='failed';receipt.error=error.message;process.exitCode=1}
finally{writeFileSync(path.join(out,'COMBOBOX_COMPONENT_BROWSER.json'),JSON.stringify(receipt,null,2));await browser.close();await new Promise(resolve=>server.close(resolve));stop()}
console.log(JSON.stringify({status:receipt.status,cases:receipt.cases.map(({phase,component,name,status})=>({phase,component,name,status})),receipt:path.join(out,'COMBOBOX_COMPONENT_BROWSER.json')}))
