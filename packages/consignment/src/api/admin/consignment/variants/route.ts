import { readStore } from "../../../../lib/stores";
import { graph } from "../../../../lib/logistics";
import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse,
) {
  const q =
    typeof req.query.q === "string" ? req.query.q.trim().slice(0, 200) : "";
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  if (
    typeof req.query.return_store_id === "string" ||
    typeof req.query.count_store_id === "string"
  ) {
    const store = await readStore(
      req.scope,
      (req.query.count_store_id || req.query.return_store_id) as string,
    );
    // Product and variant pagination are independent: neither catalog page may
    // hide a later store-eligible match. Stop only at30 eligible variants or EOF.
    const productIds: string[] = [];
    if (q)
      for (let skip = 0; ; skip += 100) {
        const products = await graph(
          req.scope,
          "product",
          ["id"],
          { title: { $ilike: `%${q}%` } },
          { take: 100, skip, order: { id: "ASC" } },
        );
        productIds.push(...products.map((p: any) => p.id));
        if (products.length < 100) break;
      }
    const filters = q
      ? {
          $or: [
            { title: { $ilike: `%${q}%` } },
            { sku: { $ilike: `%${q}%` } },
            ...(productIds.length ? [{ product_id: productIds }] : []),
          ],
        }
      : {};
    const variants: any[] = [];
    for (let skip = 0; variants.length < 30; skip += 100) {
      const page = await graph(
        req.scope,
        "variant",
        [
          "id",
          "title",
          "sku",
          "product.title",
          "manage_inventory",
          "inventory_items.inventory_item_id",
          "inventory_items.required_quantity",
        ],
        filters,
        { take: 100, skip, order: { id: "ASC" } },
      );
      const supported = page.filter(
        (v: any) =>
          v.manage_inventory &&
          v.inventory_items.length === 1 &&
          Number(v.inventory_items[0].required_quantity) === 1,
      );
      const levels = supported.length
        ? await graph(
            req.scope,
            "inventory_level",
            ["inventory_item_id", "stocked_quantity", "reserved_quantity"],
            {
              inventory_item_id: supported.map(
                (v: any) => v.inventory_items[0].inventory_item_id,
              ),
              location_id: store.id,
            },
            { take: 100 },
          )
        : [];
      const byItem = new Map(levels.map((l: any) => [l.inventory_item_id, l]));
      for (const v of supported) {
        const level: any = byItem.get(v.inventory_items[0].inventory_item_id);
        if (level)
          variants.push({
            id: v.id,
            title: v.title,
            sku: v.sku,
            product: v.product,
            expected_quantity: Number(level.stocked_quantity),
            available_quantity:
              Number(level.stocked_quantity) - Number(level.reserved_quantity),
          });
        if (variants.length === 30) break;
      }
      if (page.length < 100) break;
    }
    res.json({ variants });
    return;
  }
  const { data: products } = await query.graph({
    entity: "product",
    fields: ["id"],
    filters: { title: { $ilike: `%${q}%` } },
    pagination: { take: 100 },
  });
  const filters: any = q
    ? {
        $or: [
          { title: { $ilike: `%${q}%` } },
          { sku: { $ilike: `%${q}%` } },
          ...(products.length
            ? [{ product_id: products.map((p) => p.id) }]
            : []),
        ],
      }
    : {};
  const { data } = await query.graph({
    entity: "variant",
    fields: ["id", "title", "sku", "product.title"],
    filters,
    pagination: { take: 30 },
  });
  res.json({ variants: data });
}
