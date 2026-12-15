export type ResourceKind = "product" | "group" | "company" | "cart" | "variant";
export type ResourceRecord = {
  id: string;
  name?: string | null;
  title?: string | null;
  sku?: string | null;
  email?: string | null;
  currency_code?: string | null;
  contact?: string | null;
  completed_at?: string | null;
  company?: { name?: string | null } | null;
};
/** Human-readable target identity; native IDs stay in request payloads. */
export function resourceLabel(kind: ResourceKind, row: ResourceRecord): string {
  if (kind === "cart") {
    return [row.company?.name?.trim() || "Company", row.contact?.trim() || row.email?.trim() || "Company cart"].join(" · ");
  }
  if (kind === "variant") {
    return [row.title?.trim() || "Variant", row.sku?.trim()].filter(Boolean).join(" · ");
  }
  return row.title?.trim() || row.name?.trim() || (kind === "product" ? "Product" : kind === "group" ? "Company group" : "Company");
}

export const resourceNames: Record<ResourceKind, string> = {
  company: "Company", group: "Company group", product: "Product", variant: "Variant", cart: "Company cart",
};

export function resourcePath(kind: ResourceKind, id: string, productId?: string): string | null {
  if (!id) return null;
  const encoded = encodeURIComponent(id);
  if (kind === "variant") return productId ? `/admin/products/${encodeURIComponent(productId)}/variants/${encoded}` : null;
  return {
    product: `/admin/products/${encoded}`,
    company: `/admin/b2b/companies/${encoded}`,
    group: `/admin/b2b/company-groups/${encoded}`,
    cart: `/admin/b2b/carts/${encoded}`,
  }[kind];
}

/** Refuse an unrelated detail response instead of labelling the wrong target. */
export function resourceRecord(kind: ResourceKind, id: string, payload: unknown): ResourceRecord | null {
  if (!payload || typeof payload !== "object") return null;
  const key = kind === "group" ? "company_group" : kind;
  const record = (payload as Record<string, unknown>)[key];
  return record && typeof record === "object" && (record as ResourceRecord).id === id ? record as ResourceRecord : null;
}
