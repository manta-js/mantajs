export type ListScope = "personal" | "company" | "template";
export type ListData = {
  id?: string;
  scope: ListScope;
  customer_id: string | null;
  company_id: string | null;
  title: string;
  published: boolean;
};
export type ListContext = {
  scope: "personal" | "company";
  customer_id: string;
  company_id?: string;
};
export type Item = { id?: string; variant_id: string; quantity: number };
export class ListsError extends Error {
  constructor(
    public readonly kind: "invalid" | "forbidden" | "not_found" | "disabled",
    message: string,
  ) {
    super(message);
  }
}
const invalid = (message: string): never => {
  throw new ListsError("invalid", message);
};
export function identifier(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(value))
    invalid("Invalid identifier");
  return value as string;
}
export function title(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 200)
    invalid("Title must contain 1 to 200 characters");
  return (value as string).trim();
}
export function validateList(input: ListData): ListData {
  const name = title(input.title);
  if (
    input.scope === "personal" &&
    input.customer_id &&
    !input.company_id &&
    !input.published
  )
    identifier(input.customer_id);
  else if (
    input.scope === "company" &&
    input.company_id &&
    !input.customer_id &&
    !input.published
  )
    identifier(input.company_id);
  else if (
    input.scope === "template" &&
    !input.customer_id &&
    !input.company_id &&
    typeof input.published === "boolean"
  ) {
    /* merchant owned */
  } else invalid("Invalid list ownership or publication");
  return { ...input, title: name };
}
export function assertAccess(
  list: ListData,
  context: ListContext,
  operation: "read" | "write" = "read",
): void {
  if (list.scope === "template" && context.scope === "company" && list.published && operation === "read")
    return;
  if (
    list.scope === "personal" &&
    context.scope === "personal" &&
    list.customer_id === context.customer_id
  )
    return;
  if (
    list.scope === "company" &&
    context.scope === "company" &&
    list.company_id === context.company_id
  )
    return;
  throw new ListsError("not_found", "List not available in this context");
}
export function validateItem(
  input: Item,
): Pick<Item, "variant_id" | "quantity"> {
  identifier(input.variant_id);
  if (
    !Number.isSafeInteger(input.quantity) ||
    input.quantity < 1 ||
    input.quantity > 10000
  )
    invalid("Quantity must be an integer from 1 to 10000");
  return { variant_id: input.variant_id, quantity: input.quantity };
}
export function selectItems(
  items: readonly Item[],
  ids?: readonly string[],
): Array<Pick<Item, "variant_id" | "quantity">> {
  if (
    ids &&
    (!ids.length ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !items.some((item) => item.id === id)))
  )
    invalid("Select existing distinct list items");
  const selected = ids ? items.filter((item) => ids.includes(item.id!)) : items;
  if (!selected.length) invalid("Select at least one item");
  // A variant occurs once per list, enforced by the persistence uniqueness constraint.
  return selected.map(validateItem);
}
export function copyInput(
  source: ListData,
  context: ListContext,
  name: unknown,
): ListData {
  return validateList({
    scope: context.scope,
    customer_id: context.scope === "personal" ? context.customer_id : null,
    company_id:
      context.scope === "company" ? identifier(context.company_id) : null,
    title: title(name),
    published: false,
  });
}
