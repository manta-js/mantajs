// Real cart actions and their persisted purchase boundaries. Synthetic fixtures
// are created through the public Store API; no merchant response is mocked.
export async function runCartBoundaryJourneys({page,base,admin,fixture,check,runId,flavor,assert}) {
 const ui=base+'/app';let cart,other,copyId;
 async function store(path,method='GET',body,token=fixture.customer_tokens.alice,expected=200){
  const response=await fetch(base+path,{method,headers:{'content-type':'application/json','x-publishable-api-key':fixture.publishable_key,...(token?{authorization:`Bearer ${token}`}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(30000)});
  const text=await response.text();let data;try{data=JSON.parse(text)}catch{data={text}}
  assert.ok([expected].flat().includes(response.status),`${method} ${path}: ${response.status} ${JSON.stringify(data)}`);return data;
 }
 const companyPath=id=>`/store/b2b/companies/${id}`;
 async function prepareCart(company,email){
  const path=companyPath(company);
  let value=(await store(path+'/carts','POST',{region_id:fixture.region_id,sales_channel_id:fixture.sales_channel_id,email,shipping_address:{phone:'+33100000000'}},undefined,201)).cart;
  value=(await store(`${path}/carts/${value.id}/line-items`,'POST',{variant_id:fixture.variant_id,quantity:2})).cart;
  value=(await store(`${path}/carts/${value.id}/shipping-methods`,'POST',{option_id:fixture.shipping_option_id})).cart;return value;
 }
 const go=async path=>{await page.goto(ui+path);await page.locator('main').waitFor()};
 const countOrders=async()=>Number((await admin('/admin/b2b/orders?limit=1')).count)+Number((await admin('/admin/b2b/draft-orders?limit=1')).count);
 await check('CART-01',async()=>{
  cart=await prepareCart(fixture.company_ids.A,`cart-${runId}@example.test`);
  other=await prepareCart(fixture.company_ids.B,`other-${runId}@example.test`);
  await go('/b2b/carts');const search=page.getByPlaceholder(/search/i).first();
  const searched=page.waitForResponse(response=>response.request().method()==='GET'&&new URL(response.url()).pathname==='/admin/b2b/carts'&&new URL(response.url()).searchParams.get('q')===cart.email);
  await search.fill(cart.email);assert.ok((await searched).ok());
  await page.getByRole('link',{name:other.id,exact:true}).waitFor({state:'hidden'});
  await page.getByRole('link',{name:cart.id,exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:other.id,exact:true}).count(),0,'Search excludes another company cart');
  await search.clear();await page.getByRole('link',{name:other.id,exact:true}).waitFor();
  fixture.ui_cart=cart;
 });
 await check('CART-02',async()=>{
  assert.ok(cart,'Cart list creation must have succeeded');await go('/b2b/carts');
  await page.getByRole('link',{name:cart.id,exact:true}).click();await page.waitForURL(u=>u.pathname.endsWith('/carts/'+cart.id));
  await page.getByRole('heading',{name:'Cart '+cart.id,exact:true}).waitFor();await page.getByRole('heading',{name:'Items',exact:true}).waitFor();
  await page.getByText('Demo Canvas Bag',{exact:true}).waitFor();
  const persisted=(await admin('/admin/b2b/carts/'+cart.id)).cart;
  assert.equal(persisted.company_id||persisted.b2b_context?.company_id,fixture.company_ids.A);
  assert.equal(Number(persisted.items[0].unit_price),80);
  assert.equal(Number(persisted.item_subtotal),160);
  const amount=value=>new Intl.NumberFormat('en',{style:'currency',currency:persisted.currency_code}).format(value);
  await page.getByText('Subtotal: '+amount(160),{exact:true}).waitFor();
  await page.getByText('Shipping: '+amount(10),{exact:true}).waitFor();
  await page.getByText('Total: '+amount(170),{exact:true}).waitFor();
 });
 await check('CART-03',async()=>{
  assert.ok(cart);await go('/b2b/carts/'+cart.id);await page.getByRole('button',{name:'Copy to draft',exact:true}).click();
  await page.waitForURL(u=>/\/b2b\/draft-orders\/order_[^/]+$/.test(u.pathname));copyId=page.url().split('/').at(-1);
  await page.reload();const draft=(await admin('/admin/b2b/draft-orders/'+copyId)).draft_order;
  assert.equal(draft.b2b_context.company_id,fixture.company_ids.A);assert.equal(Number(draft.items[0].unit_price),80);
  const source=(await store(`${companyPath(fixture.company_ids.A)}/carts/${cart.id}`)).cart;assert.equal(source.completed_at,null);
  await store(`${companyPath(fixture.company_ids.A)}/carts/${cart.id}`,'POST',{email:`copy-open-${runId}@example.test`});
  fixture.ui_drafts={...(fixture.ui_drafts||{}),copy:copyId};
 });
 await check('CART-05',async()=>{
  assert.ok(other);await go('/b2b/carts/'+other.id);await page.getByRole('button',{name:'Transfer to draft',exact:true}).click();
  const dialog=page.getByRole('alertdialog');await dialog.getByRole('button',{name:'Cancel',exact:true}).click();assert.ok(page.url().endsWith('/carts/'+other.id));
  await page.getByRole('button',{name:'Transfer to draft',exact:true}).click();await page.getByRole('alertdialog').getByRole('button',{name:'Transfer cart',exact:true}).click();
  await page.waitForURL(u=>/\/b2b\/draft-orders\/order_[^/]+$/.test(u.pathname));const id=page.url().split('/').at(-1);await page.reload();
  const draft=(await admin('/admin/b2b/draft-orders/'+id)).draft_order;assert.equal(draft.b2b_context.company_id,fixture.company_ids.B);
  await store(`${companyPath(fixture.company_ids.B)}/carts/${other.id}`,'POST',{email:'must-not-write@example.test'},undefined,409);
  fixture.ui_drafts={...(fixture.ui_drafts||{}),transfer:id};
 });
 await check('CART-04',async()=>{
  const partial=fixture.partial_preparation;assert.ok(partial?.cart_id,'Persisted incomplete preparation fixture required; no false recovery coverage');
  await page.goto(ui+'/b2b/carts');await page.evaluate(({id,key})=>sessionStorage.setItem('b2b:cart-draft:'+id,key),{id:partial.cart_id,key:partial.attempt});
  const before=await countOrders();await go('/b2b/carts/'+partial.cart_id);await page.getByRole('button',{name:'Copy to draft',exact:true}).click();
  await page.getByRole('alert').filter({hasText:/recover|incomplete|partial/i}).waitFor();assert.equal(await countOrders(),before);
  assert.ok(page.url().endsWith('/carts/'+partial.cart_id));
 });
 await check('BOUNDARY-01',async()=>{
  const anon=await page.context().browser().newContext();const guest=await anon.newPage();
  try{const response=await anon.request.get(base+'/admin/b2b/companies');assert.equal(response.status(),401);await guest.goto(ui+'/b2b/companies');await guest.waitForURL(u=>u.pathname.endsWith('/login'))}finally{await anon.close()}
 });
 await check('BOUNDARY-02',async()=>{
  assert.ok(cart);await store(`${companyPath(fixture.company_ids.B)}/carts/${cart.id}`,'GET',undefined,undefined,[403,404]);
  await store(`${companyPath(fixture.company_ids.A)}/carts/${cart.id}`,'GET',undefined,fixture.customer_tokens.bob,403);
  const persisted=(await admin('/admin/b2b/carts/'+cart.id)).cart;assert.equal(persisted.company_id||persisted.b2b_context?.company_id,fixture.company_ids.A);
 });
 // The company module records the actual UI revocation with the same customer
 // session; this independent check requires its persisted evidence, not just status text.
 await check('BOUNDARY-03',async()=>{
  assert.ok(fixture.ui_boundary?.buyer_revocation,'Buyer module must demonstrate UI revoke, existing Store token refusal and UI restoration');
  assert.equal(fixture.ui_boundary.buyer_revocation.refused_status,403);
  assert.equal(fixture.ui_boundary.buyer_revocation.restored_status,200);
  await store(companyPath(fixture.company_ids.A));
 });
 await check('BOUNDARY-04',async()=>{
  assert.ok(fixture.ui_boundary?.group_repricing,'Commerce module must show UI group removal changes actual native price/discount, not just a membership count');
  const evidence=fixture.ui_boundary.group_repricing;assert.notEqual(evidence.before,evidence.after);assert.equal(evidence.refreshed,true);
 });
 await check('BOUNDARY-05',async()=>{
  await go('/b2b/create');const before=(await admin('/admin/b2b/companies?limit=1')).count;
  await page.getByRole('button',{name:'Create company',exact:true}).click();await page.getByRole('alert').filter({hasText:/company name/i}).waitFor();
  assert.equal((await admin('/admin/b2b/companies?limit=1')).count,before);await page.getByLabel('Company name',{exact:true}).fill(`Validation ${runId}`);
  await page.getByRole('button',{name:'Create company',exact:true}).click();await page.getByRole('alert').filter({hasText:/address, city, postal code and country/i}).waitFor();
  assert.equal((await admin('/admin/b2b/companies?limit=1')).count,before);await page.getByRole('button',{name:'Cancel',exact:true}).click();
 });
 return [{boundary:'CART-04 uses an explicit synthetic persisted checkpoint fault; no process-kill coverage claimed',flavor}];
}
