/** Keep route-provided detail labels and links while showing the commerce context. */
export function contextualizeBreadcrumbs<T>(
  pathname: string,
  crumbs: { label: T; path: string }[],
  labels: { catalog: T; b2c: T; b2b: T; sales?: T }
): { label: T; path: string }[] {
  const family = pathname.split("/")[1]
  if (["products", "collections", "categories", "product-options", "inventory", "reservations"].includes(family)) {
    return [{ label: labels.catalog, path: "/products" }, ...crumbs]
  }
  if (family === "b2b") {
    const sales = ["draft-orders", "carts", "sales-proposals"].includes(pathname.split("/")[2])
    return [
      { label: labels.b2b, path: "/b2b/orders" },
      ...(sales && labels.sales ? [{ label: labels.sales, path: "" }] : []),
      ...crumbs.filter((crumb) => crumb.path.replace(/\/$/, "") !== "/b2b"),
    ]
  }
  if (["orders", "draft-orders", "promotions", "campaigns", "price-lists", "customers", "customer-groups"].includes(family)) {
    return [{ label: labels.b2c, path: "/orders" }, ...crumbs]
  }
  return crumbs
}
