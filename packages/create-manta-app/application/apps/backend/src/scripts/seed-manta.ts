import { createProductsWorkflow } from '@medusajs/medusa/core-flows'
import { ContainerRegistrationKeys, ProductStatus } from '@medusajs/framework/utils'
import type { ExecArgs } from '@medusajs/framework/types'
import { mkdir, writeFile } from 'node:fs/promises'
import catalog from '../lib/catalog-seed.json'

export default async function seedManta({ container }: ExecArgs) {
  if (process.env.STARTER_DEMO_SEED !== '1' || process.env.NODE_ENV === 'production') throw new Error('Demo seed must be explicitly enabled outside production')
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: channels } = await query.graph({entity:'sales_channel',fields:['id','name'],filters:{name:['Manta Storefront','Default Sales Channel']}})
  const { data: profiles } = await query.graph({entity:'shipping_profile',fields:['id']})
  const { data: regions } = await query.graph({entity:'region',fields:['id','countries.iso_2'],filters:{currency_code:'eur'}})
  const { data: keys } = await query.graph({entity:'api_key',fields:['token'],filters:{type:'publishable',title:'Default Publishable API Key'}})
  if (!channels[0] || !profiles[0] || !regions[0] || !keys[0]) throw new Error('Run native migrations first')
  for (const product of catalog.products) {
    const { data: existing } = await query.graph({entity:'product',fields:['id','metadata'],filters:{handle:product.id}})
    if (existing.length) {
      if(existing.length !== 1 || existing[0].metadata?.manta_seed !== catalog.version) throw new Error('Catalog ownership collision')
      continue
    }
    await createProductsWorkflow(container).run({input:{products:[{
      title:product.name,handle:product.id,status:ProductStatus.PUBLISHED,
      description:'Manta® essentials. Considered materials, made for every day.',
      shipping_profile_id:profiles[0].id,
      thumbnail:`${process.env.STARTER_BACKEND_URL}/static/manta/${product.image}`,
      images:[{url:`${process.env.STARTER_BACKEND_URL}/static/manta/${product.image}`}],
      metadata:{manta_seed:catalog.version,manta_catalog_id:product.id,trade_price:product.tradePrice,category:product.category,collection:product.collection,color:product.color},
      options:[{title:'Size',values:catalog.sizes}],
      variants:catalog.sizes.map(size=>({title:size,sku:`MANTA-${product.id.toUpperCase()}-${size}`,manage_inventory:false,options:{Size:size},prices:[{currency_code:'eur',amount:product.price}]})),
      sales_channels:[{id:channels[0].id}]
    }]}})
  }
  const { data: products } = await query.graph({entity:'product',fields:['id','handle','variants.id','variants.sku'],filters:{handle:catalog.products.map(p=>p.id)}})
  await mkdir('.starter',{recursive:true,mode:0o700})
  const context={region_id:regions[0].id,sales_channel_id:channels[0].id,publishable_key:keys[0].token,products}
  await writeFile('.starter/catalog-manifest.json',JSON.stringify(context,null,2),{mode:0o600})
  if (process.env.MANTA_PROFILE === 'b2c') await writeFile('.starter/demo-manifest.json',JSON.stringify({...context,accounts:[],companies:[]}),{mode:0o600})
}
