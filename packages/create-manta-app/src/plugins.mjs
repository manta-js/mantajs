const profiles = new Map([
  ['core', []],
  ['sales-desk', ['sales-proposals']],
  ['approvals', ['approvals']],
  ['sales-desk-approvals', ['sales-proposals', 'approvals']],
])
export function selectedPlugins(composition='core'){
  if(!profiles.has(composition))throw new Error('Invalid static composition. Use --composition core, sales-proposals, approvals or sales-proposals,approvals.')
  return [...profiles.get(composition)]
}
export function compositionFor(plugins){
  for(const [name,ids] of profiles)if(ids.length===plugins.length&&ids.every(id=>plugins.includes(id)))return name
  throw new Error('Unknown or duplicate plugin in --composition.')
}
export function profilesFor(composition){
  const selected=selectedPlugins(composition)
  return [...profiles.keys()].filter(name=>selectedPlugins(name).every(id=>selected.includes(id)))
}

// The Medusa distribution already ships the matching Stripe provider.
export function stripeSettings({stripe,storefront,install,skipDb},env=process.env){
  if(!stripe)return {}
  const expected={STRIPE_API_KEY:/^sk_test_[a-zA-Z0-9]+$/,STRIPE_WEBHOOK_SECRET:/^whsec_[a-zA-Z0-9]+$/}
  if(storefront!==false)expected.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=/^pk_test_[a-zA-Z0-9]+$/
  if(!Object.keys(expected).some(key=>env[key]))return Object.fromEntries(Object.keys(expected).map(key=>[key,'']))
  const values={}
  for(const [key,pattern] of Object.entries(expected)){
    const value=env[key]??''
    if((value||install&&!skipDb)&&!pattern.test(value))throw new Error('Set '+key+' for Stripe test mode, or use --skip-db to configure it later.')
    values[key]=value
  }
  return values
}
