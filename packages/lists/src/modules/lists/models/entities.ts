import { model } from '@medusajs/framework/utils';
export const SavedList = model.define('saved_list',{
 id:model.id({prefix:'lst'}).primaryKey(),
 scope:model.enum(['personal','company','template']),
 customer_id:model.text().nullable(), company_id:model.text().nullable(),
 title:model.text(), published:model.boolean().default(false),
 items:model.hasMany(()=>SavedListItem,{mappedBy:'list'}),
}).cascades({delete:['items']});
export const SavedListItem = model.define('saved_list_item',{
 id:model.id({prefix:'lsti'}).primaryKey(),
 list:model.belongsTo(()=>SavedList,{mappedBy:'items'}),
 variant_id:model.text(), quantity:model.number(),
});
export const ListsSettings = model.define('lists_settings',{
 id:model.id({prefix:'lstset'}).primaryKey(), enabled:model.boolean().default(true),
 personal_enabled:model.boolean().default(true), company_enabled:model.boolean().default(true), templates_enabled:model.boolean().default(true),
});
