import { directoryRows, type DirectoryQuery } from "./company-directory";

export const companySearchEvents = [
  "created",
  "updated",
  "deleted",
  "restored",
].flatMap((action) => [
  `b2b_core.b2b-company.${action}`,
  `b2b_core.b2b-company-address.${action}`,
  `b2b_core.b2b-buyer.${action}`,
  `customer.customer.${action}`,
  `customer.${action}`,
]);
export function companyDeleted(event: any) {
  return event.name === "b2b_core.b2b-company.deleted";
}
export async function companyEventIds(
  event: any,
  context: any,
): Promise<string[]> {
  const value = event.data?.id;
  const ids: string[] = Array.isArray(value) ? value : value ? [value] : [];
  if (!ids.length) return [];
  if (/\.b2b-company\./.test(event.name)) return ids;
  const query = context.container.query as DirectoryQuery;
  const address = event.name.includes("b2b-company-address.");
  const buyer = event.name.includes("b2b-buyer.");
  const rows = await directoryRows(
    query,
    address ? "b2b_company_address" : "b2b_buyer",
    ["company_id"],
    address || buyer ? { id: ids } : { customer_id: ids },
    true,
  );
  // A hard-deleted child no longer has an owner row. Its indexed reverse IDs
  // let us refresh the former owner as well, removing stale contact information.
  const previous = await query.search({
    entity: "b2b_company",
    fields: ["id"],
    filters: {
      [address ? "address_ids" : buyer ? "buyer_ids" : "customer_ids"]: {
        $overlaps: ids,
      },
    },
    pagination: { take: 200, skip: 0 },
    search_options: { count: "exact" },
  });
  const owners = new Set(rows.map((row) => row.company_id));
  for (const row of previous.data) owners.add(row.id);
  const count = previous.search_result?.metadata?.count || 0;
  for (let skip = 200; skip < count; skip += 200) {
    const page = await query.search({
      entity: "b2b_company",
      fields: ["id"],
      filters: {
        [address ? "address_ids" : buyer ? "buyer_ids" : "customer_ids"]: {
          $overlaps: ids,
        },
      },
      pagination: { take: 200, skip },
      search_options: { count: "exact" },
    });
    for (const row of page.data) owners.add(row.id);
  }
  return [...owners];
}
