import { setTimeout as delay } from "node:timers/promises";
import type { Knex } from "@medusajs/framework/mikro-orm/knex";
import type { ISearchModuleService, MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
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

// Public entity events are guarded before native ingestion. Search 2.23.1 starts
// its initial seed in the background, so "pending" alone cannot justify an ack.
export const companySearchRefreshEvent = "b2b_core.company-search.refresh";
export async function ingestCompanySearchEvent(
  event: { name: string; data: any }, container: MedusaContainer,
  activationTimeoutMs = 30_000,
) {
  const search = container.resolve<ISearchModuleService>(Modules.SEARCH, { allowUnregistered: true });
  if (!search) return;
  const index = (await search.listIndexes()).find((index) => index.name === "b2b_company");
  if (!index) return;
  if (index.status === "pending") {
    // Native listIndexes collapses an unstarted version and a running first seed
    // to pending. Read-only coupling to Search 2.23.1 bookkeeping distinguishes
    // them; all actual indexing stays through public Search.ingest.
    const database = container.resolve<Knex>(ContainerRegistrationKeys.PG_CONNECTION);
    const state = async () => {
      const { rows } = await database.raw<{ rows: { active_version: number | null; status: string | null }[] }>(`
        select i.active_version, v.status from search_index i
        left join lateral (
          select status from search_index_version
          where search_index_id = i.id and deleted_at is null
          order by version desc limit 1
        ) v on true
        where i.name = ? and i.deleted_at is null
      `, ["b2b_company"]);
      return rows[0];
    };
    let version = await state();
    // The mutation committed before this event. Native persists BUILDING before
    // its first graph read, so an unstarted full seed will include that mutation.
    if (!version || (version.active_version == null && (version.status === "pending" || version.status == null))) return;
    const deadline = Date.now() + activationTimeoutMs;
    while (version?.active_version == null) {
      if (Date.now() >= deadline)
        throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Company search activation is not ready; retry this event");
      await delay(Math.min(250, Math.max(0, deadline - Date.now())));
      version = await state();
    }
  }
  // Preserve native retry and provider task settlement. No private bus event is
  // emitted: this subscriber acknowledges only after the actual write settles.
  return await search.ingest({ name: companySearchRefreshEvent, data: event });
}
