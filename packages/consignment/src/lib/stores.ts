import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import companyLocation from "../links/company-stock-location";

export async function readLinks(
  container: MedusaContainer,
  filters: Record<string, unknown> = {},
) {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: companyLocation.entryPoint,
      fields: [
        "b2b_company_id",
        "stock_location_id",
        "is_consignment",
        "company.id",
        "company.name",
        "stock_location.id",
        "stock_location.name",
      ],
      filters,
    });
  return data;
}
export function presentStore(row: any) {
  return {
    id: row.stock_location.id,
    name: row.stock_location.name,
    company: row.company,
    last_sales_period: null,
  };
}
export async function readStore(container: MedusaContainer, id: string) {
  const [row] = await readLinks(container, {
    stock_location_id: id,
    is_consignment: true,
  });
  if (!row?.stock_location || !row?.company) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Consignment store not found",
    );
  }
  return {
    ...presentStore(row),
    last_sales_period: await lastSalesPeriod(container, id),
  };
}
export async function readStock(container: MedusaContainer, id: string) {
  await readStore(container, id);
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "inventory_item",
      fields: [
        "id",
        "location_levels.location_id",
        "location_levels.stocked_quantity",
        "variants.id",
        "variants.title",
        "variants.product.title",
      ],
      filters: { location_levels: { location_id: id } },
    });
  return data.flatMap((item: any) => {
    const level = item.location_levels.find(
      (level: any) => level.location_id === id,
    );
    return level
      ? item.variants.map((variant: any) => ({
          product: variant.product.title,
          variant: variant.title,
          quantity: Number(level.stocked_quantity),
        }))
      : [];
  });
}

export async function lastSalesPeriod(container: MedusaContainer, id: string) {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "consignment_sales_report",
      fields: ["period_start", "period_end"],
      filters: { stock_location_id: id, status: "validated" },
      pagination: { take: 1, order: { period_end: "DESC" } },
    });
  return data[0]
    ? {
        start: new Date(data[0].period_start).toISOString().slice(0, 10),
        end: new Date(data[0].period_end).toISOString().slice(0, 10),
      }
    : null;
}
