// Native Customer Groups are part of the promised personal-commerce boundary.
// Only the isolated customer is arranged through API; all group mutations use UI.
export async function runCustomerGroupJourneys({page, base, admin, fixture, check, runId, assert}) {
  const name = `Personal group ${runId}`
  const email = `group-${runId}@example.test`
  let id, customer
  const modal = () => page.getByRole('dialog')
  const go = path => page.goto(`${base}/app/customer-groups${path}`)
  const read = async () => (await admin(`/admin/customer-groups/${id}?fields=${encodeURIComponent('id,name,metadata,*customers')}`)).customer_group
  const commit = async (click, path, method='POST') => {
    const [result] = await Promise.all([page.waitForResponse(r => r.request().method()===method && new URL(r.url()).pathname===path),click()])
    assert.ok(result.ok(), `${method} ${path}: ${result.status()} ${await result.text()}`)
    return result
  }
  const reopen = async () => {await go(`/${id}`);await page.getByRole('heading',{name: (await read()).name,exact:true}).waitFor()}
  const generalMenu = async () => {
    const heading=page.getByRole('heading',{name:(await read()).name,exact:true})
    await heading.locator('..').locator('button[aria-haspopup="menu"]').click()
  }
  await check('CUSTOMER-GROUP-01', async () => {
    customer=(await admin('/admin/customers','POST',{email,first_name:'Personal',last_name:runId})).customer
    await go('');await page.getByRole('link',{name:'Create',exact:true}).click()
    await modal().locator('input[name="name"]').fill(name)
    const result=await commit(()=>modal().getByRole('button',{name:'Create',exact:true}).click(),'/admin/customer-groups')
    id=(await result.json()).customer_group.id
    await page.waitForURL(u=>u.pathname===`/app/customer-groups/${id}`)
    await reopen();assert.equal((await read()).name,name)
    await generalMenu();await page.getByRole('menuitem',{name:'Edit',exact:true}).click()
    await modal().locator('input[name="name"]').fill(name+' edited')
    await commit(()=>modal().getByRole('button',{name:'Save',exact:true}).click(),`/admin/customer-groups/${id}`)
    await page.waitForURL(u=>u.pathname===`/app/customer-groups/${id}`)
    await reopen();assert.equal((await read()).name,name+' edited')
    return {group_id:id,fixture_customer_id:customer.id,fixture_boundary:'Customer only created via native API; group create and edit use actual UI'}
  })
  await check('CUSTOMER-GROUP-02', async () => {
    assert.ok(id&&customer);await reopen()
    await page.locator(`a[href="/app/customer-groups/${id}/add-customers"],a[href="/customer-groups/${id}/add-customers"]`).click()
    const search=modal().getByPlaceholder('Search', {exact:false}).first()
    await search.fill(email)
    const row=modal().getByRole('row').filter({hasText:email})
    await row.getByRole('checkbox').check()
    await commit(()=>modal().getByRole('button',{name:'Save',exact:true}).click(),`/admin/customer-groups/${id}/customers`)
    await page.waitForURL(u=>u.pathname===`/app/customer-groups/${id}`)
    await reopen();assert.ok((await read()).customers.some(c=>c.id===customer.id))
    const member=page.getByRole('row').filter({hasText:email})
    await member.locator('button[aria-haspopup="menu"]').click()
    await page.getByRole('menuitem',{name:'Remove',exact:true}).click()
    await commit(()=>page.getByRole('alertdialog').getByRole('button',{name:'Continue',exact:true}).click(),`/admin/customer-groups/${id}/customers`)
    await reopen();assert.ok(!(await read()).customers.some(c=>c.id===customer.id))
    assert.equal((await admin(`/admin/customers/${customer.id}`)).customer.id,customer.id)
  })
  await check('CUSTOMER-GROUP-03', async () => {
    assert.ok(id);await reopen()
    await page.locator(`main a[href$="/metadata/edit"]`).first().click()
    await modal().getByPlaceholder('Key',{exact:true}).first().fill('merchant_note')
    await modal().getByPlaceholder('Value',{exact:true}).first().fill(runId)
    await commit(()=>modal().getByRole('button',{name:'Save',exact:true}).click(),`/admin/customer-groups/${id}`)
    await page.waitForURL(u=>u.pathname===`/app/customer-groups/${id}`)
    await reopen();assert.equal((await read()).metadata.merchant_note,runId)
  })
  await check('CUSTOMER-GROUP-04', async () => {
    assert.ok(id);await reopen();await generalMenu()
    await page.getByRole('menuitem',{name:'Delete',exact:true}).click()
    await commit(()=>page.getByRole('alertdialog').getByRole('button',{name:'Delete',exact:true}).click(),`/admin/customer-groups/${id}`,'DELETE')
    await page.waitForURL(u=>u.pathname==='/app/customer-groups')
    assert.ok(!(await admin('/admin/customer-groups?limit=100')).customer_groups.some(g=>g.id===id))
    assert.equal((await admin(`/admin/customers/${customer.id}`)).customer.id,customer.id)
    const deleted=await page.request.get(`${base}/admin/customer-groups/${id}`)
    assert.equal(deleted.status(),404)
    return {expected_deleted_resource:id,deletion:{read_status:deleted.status(),exited_detail:true}}
  })
}
