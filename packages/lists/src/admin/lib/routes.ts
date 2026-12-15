import type { SavedList } from "./client";
export const listCollectionPath = (scope?: SavedList["scope"]) => scope === "template" ? "/b2b/product-lists" : scope === "company" ? "/b2b/company-wishlists" : "/lists";
export const listDetailPath = (list: Pick<SavedList, "id" | "scope">) => `${listCollectionPath(list.scope)}/${list.id}`;
