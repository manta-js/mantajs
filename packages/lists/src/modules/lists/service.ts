import { InjectManager, InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";
import type { Context } from "@medusajs/framework/types";
import type { EntityManager } from "@medusajs/framework/mikro-orm/postgresql";
import { SavedList, SavedListItem, ListsSettings } from "./models/entities";
import type { Item, ListData } from "../../lib/policy";
import { listsModuleComposition, type ListsComposition } from "../../lib/composition";
type Ctx=Context<EntityManager>;
/** Generated CRUD is privileged infrastructure; Store callers use the authorized HTTP API. */
export default class ListsService extends MedusaService({SavedList,SavedListItem,ListsSettings}) {
  readonly compositionSettings: ListsComposition;
  constructor(...args: any[]) {
    super(...args);
    this.compositionSettings = listsModuleComposition(args[1]);
  }
  @InjectManager()
  async copySavedList(input:ListData, items:Pick<Item,"variant_id"|"quantity">[], @MedusaContext() context:Ctx={}) {
    return this.copySavedList_(input,items,context);
  }
  /** One transaction: a failing line never leaves an empty or partially copied list. */
  @InjectTransactionManager()
  protected async copySavedList_(input:ListData, items:Pick<Item,"variant_id"|"quantity">[], @MedusaContext() context:Ctx={}) {
    const list=await this.createSavedLists(input,context);
    const copiedItems=items.length?await this.createSavedListItems(items.map(item=>({...item,list_id:list.id})),context):[];
    return {...list,items:copiedItems};
  }
}
