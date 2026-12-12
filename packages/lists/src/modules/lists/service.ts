import { MedusaService } from "@medusajs/framework/utils";
import { SavedList, SavedListItem, ListsSettings } from "./models/entities";
/** Generated CRUD is privileged infrastructure; Store callers use the authorized HTTP API. */
export default class ListsService extends MedusaService({
  SavedList,
  SavedListItem,
  ListsSettings,
}) {}
