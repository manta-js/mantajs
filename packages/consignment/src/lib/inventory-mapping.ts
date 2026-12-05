import { graph, invalidLogistics } from "./logistics";
// One native variant = one managed native inventory unit; refuse ambiguous mappings.
export async function mapConsignmentLines(container: any, lines: any[]) {
  const mapped: any[] = [];
  for (const line of lines) {
    const [v] = await graph(
      container,
      "variant",
      [
        "id",
        "title",
        "sku",
        "barcode",
        "product.title",
        "manage_inventory",
        "inventory_items.inventory_item_id",
        "inventory_items.required_quantity",
      ],
      { id: line.variant_id },
    );
    if (
      !v?.manage_inventory ||
      v.inventory_items?.length !== 1 ||
      Number(v.inventory_items[0].required_quantity) !== 1
    )
      throw invalidLogistics(
        "Consignment requires managed variants with exactly one inventory item and one inventory unit per variant. Bundles are unsupported.",
      );
    if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0)
      throw invalidLogistics("All quantities must be positive integers");
    mapped.push({
      ...line,
      inventory_item_id: v.inventory_items[0].inventory_item_id,
      sku: v.sku || "",
      barcode: v.barcode || "",
      product: line.product || v.product.title,
      variant: line.variant || v.title,
      title: `${line.product || v.product.title} · ${line.variant || v.title}`,
    });
  }
  if (new Set(mapped.map((l) => l.inventory_item_id)).size !== mapped.length)
    throw invalidLogistics(
      "Variants sharing an inventory item are unsupported; choose distinct inventory items",
    );
  return mapped;
}
