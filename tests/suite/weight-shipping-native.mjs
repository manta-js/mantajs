import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
const [fixturePath,credentialsPath,output]=process.argv.slice(2);
const fixture=JSON.parse(await readFile(fixturePath,'utf8'));
const credentials=JSON.parse(await readFile(credentialsPath,'utf8'));
const base='http://127.0.0.1:9978';let token;const checks=[];
async function api(path,body,method=body?'POST':'GET'){
 const response=await fetch(base+path,{method,headers:{'content-type':'application/json',...(token?{authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});const raw=await response.text();let data;try{data=JSON.parse(raw)}catch{data={raw}};return {status:response.status,data};
}
const auth=await api('/auth/user/emailpass',credentials);assert.equal(auth.status,200);token=auth.data.token;
assert.equal((await api(`/admin/products/${fixture.product_id}`,{weight:1000})).status,200);
const tariff={currency_code:'eur',is_tax_inclusive:false,zones:[{name:'Synthetic France',countries:['fr'],bands:[{min_weight:0,max_weight:3000,amount:8.5},{min_weight:3000,max_weight:5000,amount:12}]}]};
const created=await api('/admin/weight-shipping/rate-cards',{name:'Synthetic native archive shipping',...tariff});assert.equal(created.status,201,JSON.stringify(created));const card=created.data.rate_card.id;const version=created.data.version.id;assert.ok(card&&version);
assert.equal((await api(`/admin/weight-shipping/rate-cards/${card}/publish`,{version_id:version})).status,200);
async function calculate(quantity,extra={}){return api('/admin/weight-shipping/calculate',{rate_card_id:card,country_code:'fr',currency_code:'eur',items:[{variant_id:fixture.variant_id,quantity}],...extra})}
for(const [quantity,amount] of [[1,8.5],[3,8.5],[4,12]]){const response=await calculate(quantity);assert.equal(response.status,200,JSON.stringify(response));assert.equal(Number(response.data.quote.amount),amount);checks.push({quantity,amount});}
for(const extra of [{country_code:'us'},{currency_code:'usd'}])assert.equal((await calculate(1,extra)).status,400);
assert.equal((await calculate(0)).status,400);checks.push({rejects:['unmapped country','wrong currency','zero quantity']});
const changed=structuredClone(tariff);changed.zones[0].bands[0].amount=9;
const second=await api(`/admin/weight-shipping/rate-cards/${card}/versions`,changed);assert.equal(second.status,201);
assert.equal((await api(`/admin/weight-shipping/rate-cards/${card}/publish`,{version_id:second.data.version.id})).status,200);
assert.equal(Number((await calculate(1)).data.quote.amount),9);
assert.equal(Number((await calculate(1,{version_id:version})).data.quote.amount),8.5);checks.push({published:9,pinned_old_version:8.5});
assert.equal((await api(`/admin/weight-shipping/rate-cards/${card}`,undefined,'DELETE')).status,204);
await writeFile(output,JSON.stringify({status:'passed',checks,native_product_id:fixture.product_id,native_variant_id:fixture.variant_id},null,2)+'\n');console.log('PASS native weight Shipping HTTP: live product weight, boundaries, invalid data, publication and pinned version');
