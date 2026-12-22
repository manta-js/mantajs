import {spawnSync} from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {select} from '../src/select.mjs';
function terminal(){const input=new PassThrough();input.isTTY=true;input.isRaw=false;input.setRawMode=value=>{input.isRaw=value};let output='';return {input,output:{write:chunk=>{output+=chunk}},text:()=>output};}
const choices=[{value:'none',label:'No storefront'},{value:'manta',label:'Manta — Fashion'},{value:'forge',label:'Forge — Industrial'}];
for(const [keys,expected]of [[['up','return'],'none'],[['return'],'manta'],[['down','return'],'forge'],[['home','return'],'none'],[['end','return'],'forge'],[['down','down','return'],'forge']])test('one exclusive choice via '+keys.join(', '),async()=>{
 const t=terminal(),result=select('Storefront',choices,'manta',t);
 for(const name of keys)t.input.emit('keypress','',{name});
 assert.equal(await result,expected);assert.equal(t.input.isRaw,false);assert.equal(t.input.listenerCount('keypress'),0);assert.match(t.text(),/↑\/↓ to move/);assert.match(t.text(),/\x1b\[\?25h/);
});
for(const key of [{name:'c',ctrl:true},{name:'d',ctrl:true},{name:'escape'}])test('cancel restores terminal on '+key.name,async()=>{
 const t=terminal(),result=select('Storefront',choices,'manta',t);t.input.emit('keypress','',key);
 await assert.rejects(result,/cancelled/);assert.equal(t.input.isRaw,false);assert.equal(t.input.listenerCount('keypress'),0);
});
test('arbitrary text never becomes a choice',async()=>{const t=terminal(),result=select('Storefront',choices,'manta',t);t.input.emit('keypress','unexpected',{name:'x'});t.input.emit('keypress','',{name:'return'});assert.equal(await result,'manta')});
test('closed input restores raw mode and rejects',async()=>{const t=terminal(),result=select('Storefront',choices,'manta',t);t.input.emit('end');await assert.rejects(result,/cancelled/);assert.equal(t.input.isRaw,false)});
test('noninteractive input gets a clear unattended instruction',async()=>{const t=terminal();t.input.isTTY=false;await assert.rejects(select('Storefront',choices,'manta',t),/--yes/)});

test('terminal write failure still restores input mode and removes listeners',async()=>{const t=terminal();let writes=0;t.output.write=()=>{if(++writes>1)throw Error('output closed')};await assert.rejects(select('Storefront',choices,'manta',t),/output closed/);assert.equal(t.input.isRaw,false);assert.equal(t.input.listenerCount('keypress'),0)});

test('terminal write failure on an arrow key rejects and restores input mode',async()=>{const t=terminal(),result=select('Storefront',choices,'manta',t);t.output.write=()=>{throw Error('output closed')};assert.doesNotThrow(()=>t.input.emit('keypress','',{name:'down'}));await assert.rejects(result,/output closed/);assert.equal(t.input.isRaw,false);assert.equal(t.input.listenerCount('keypress'),0)});
test('private answers preserve password spaces without echoing the secret',()=>{
 const moduleUrl=new URL('../src/prompts.mjs',import.meta.url).href;
 const program=`import {withPrompts} from ${JSON.stringify(moduleUrl)};const password=await withPrompts(ask=>ask('Password: ',{private:true}));console.log('__RESULT__'+JSON.stringify(password));`;
 const password='  synthetic password with spaces  ';
 const child=spawnSync(process.execPath,['--input-type=module','-e',program],{input:password+'\n',encoding:'utf8',timeout:3000});
 assert.equal(child.status,0,child.stderr);const [before,result]=child.stdout.split('__RESULT__');assert.ok(result);assert.equal(JSON.parse(result.trim()),password);assert.ok(!before.includes(password));
});

import {multiselect} from '../src/select.mjs';
for (const [keys,expected] of [
  [[],['sales-proposals']],
  [['space'],[]],
  [['space','space'],['sales-proposals']],
  [['down','space'],['sales-proposals','other']],
  [['down','space','up','space'],['other']],
])test('Plugins selection via '+(keys.join(', ')||'default'),async()=>{
  const t=terminal();
  const result=multiselect('Plugins',[{label:'Sales Proposal',value:'sales-proposals',description:'Request quotes'},{label:'Other',value:'other'}],['sales-proposals'],t);
  for(const name of [...keys,'return'])t.input.emit('keypress','',{name});
  assert.deepEqual(await result,expected);
  assert.equal(t.input.isRaw,false);
  assert.equal(t.input.listenerCount('keypress'),0);
});
