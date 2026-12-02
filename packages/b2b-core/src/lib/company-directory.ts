import type { Knex } from "@medusajs/framework/mikro-orm/knex";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";

/** Shared, paged projections for the private company search index and Admin. */
export type DirectoryQuery = {
  graph: (input: any) => Promise<{ data: any[] }>;
  search: (input: any) => Promise<any>;
};
export const companyFields = [
  "id",
  "name",
  "slug",
  "status",
  "currency_code",
  "created_at",
  "updated_at",
];

// Fold both indexed text and queries: pg_trgm does not use the full-text
// analyzer's unaccent configuration. Business/display values stay unchanged.
export function normalizeCompanySearch(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

// Query.graph defaults to a limited page. Explicit cursor pagination avoids silently
// truncating employees, addresses or orders on larger wholesale accounts.
export async function directoryRows(
  query: Pick<DirectoryQuery, "graph">,
  entity: string,
  fields: string[],
  filters: any = {},
  withDeleted = false,
) {
  const rows: any[] = [];
  let cursor: string | undefined;
  for (;;) {
    const { data } = await query.graph({
      entity,
      fields: [...new Set(["id", ...fields])],
      filters: cursor ? { $and: [filters, { id: { $gt: cursor } }] } : filters,
      pagination: { take: 200, order: { id: "ASC" } },
      withDeleted,
    });
    rows.push(...data);
    if (data.length < 200) return rows;
    cursor = data[data.length - 1].id;
  }
}

export async function companyDocuments(rows: any[], context: any) {
  if (!rows.length) return [];
  const query = context.container.query as DirectoryQuery;
  const ids = rows.map((row) => row.id);
  const [addresses, buyers] = await Promise.all([
    directoryRows(
      query,
      "b2b_company_address",
      [
        "company_id",
        "kind",
        "city",
        "country_code",
        "company",
        "label",
        "first_name",
        "last_name",
        "phone",
      ],
      { company_id: ids },
    ),
    directoryRows(query, "b2b_buyer", ["company_id", "customer_id"], {
      company_id: ids,
      active: true,
    }),
  ]);
  const customerIds = [...new Set(buyers.map((row) => row.customer_id))];
  const customers = customerIds.length
    ? await directoryRows(
        query,
        "customer",
        ["first_name", "last_name", "email"],
        { id: customerIds },
      )
    : [];
  const contacts = new Map(customers.map((row) => [row.id, row]));
  return rows.map((row) => {
    const owned = addresses.filter((address) => address.company_id === row.id);
    const billing = owned.find((address) => address.kind === "billing");
    const employees = buyers
      .filter((buyer) => buyer.company_id === row.id)
      .flatMap((buyer) =>
        contacts.get(buyer.customer_id)
          ? [contacts.get(buyer.customer_id)]
          : [],
      );
    return {
      ...row,
      normalized_name: normalizeCompanySearch(row.name || ""),
      country_code: billing?.country_code || "",
      city: billing?.city || "",
      normalized_city: normalizeCompanySearch(billing?.city || ""),
      address_ids: owned.map((address) => address.id),
      buyer_ids: buyers
        .filter((buyer) => buyer.company_id === row.id)
        .map((buyer) => buyer.id),
      customer_ids: employees.map((customer) => customer.id),
      contact_text: normalizeCompanySearch(
        [
          billing?.company,
          billing?.label,
          billing?.first_name,
          billing?.last_name,
          billing?.phone,
          ...owned.map((address) => address.city),
          ...employees.flatMap((customer) => [
            customer.first_name,
            customer.last_name,
            customer.email,
          ]),
        ]
          .filter(Boolean)
          .join(" "),
      ),
    };
  });
}

/** Count in the database; only one aggregate row per displayed company crosses the connection. */
export async function enrichCompanyCounts(
  database: Pick<Knex, "raw">,
  rows: any[],
) {
  if (!rows.length) return [];
  const { rows: counts } = await database.raw<{
    rows: {
      company_id: string;
      buyer_count: string;
      sales_representative_count: string;
      order_count: string;
    }[];
  }>(
    `
    select c.id as company_id,
      (select count(*) from b2b_buyer b
        where b.company_id = c.id and b.active = true and b.deleted_at is null) as buyer_count,
      (select count(*) from b2b_sales_representative r
        where r.company_id = c.id and r.deleted_at is null) as sales_representative_count,
      (select count(*) from b2b_order_context ctx
        join "order" o on o.id = ctx.order_id and o.deleted_at is null
        where ctx.company_id = c.id and ctx.deleted_at is null
          and o.is_draft_order = false and o.status <> 'canceled') as order_count
    from b2b_company c
    where c.id = any(?::text[]) and c.deleted_at is null
  `,
    [rows.map((row) => row.id)],
  );
  const byCompany = new Map(counts.map((count) => [count.company_id, count]));
  return rows.map((row) => {
    const count = byCompany.get(row.id);
    return {
      ...row,
      country_code: row.country_code || null,
      city: row.city || null,
      buyer_count: Number(count?.buyer_count ?? 0),
      sales_representative_count: Number(
        count?.sales_representative_count ?? 0,
      ),
      order_count: Number(count?.order_count ?? 0),
    };
  });
}

export async function companyFilterOptions(req: any, res: any) {
  const database = req.scope.resolve(
    ContainerRegistrationKeys.PG_CONNECTION,
  ) as Knex;
  const {
    rows: [options],
  } = await database.raw<{
    rows: {
      countries: string[] | null;
      cities: string[] | null;
      currencies: string[] | null;
    }[];
  }>(`
    select array_agg(distinct a.country_code) filter (where a.country_code <> '') as countries,
      array_agg(distinct a.city) filter (where a.city <> '') as cities,
      array_agg(distinct c.currency_code) filter (where c.currency_code <> '') as currencies
    from b2b_company c
    left join b2b_company_address a on a.company_id = c.id
      and a.kind = 'billing' and a.deleted_at is null
    where c.deleted_at is null
  `);
  const sorted = (values: string[] | null) =>
    (values || []).sort((a, b) => a.localeCompare(b));
  return res.json({
    countries: sorted(options.countries),
    cities: sorted(options.cities),
    currencies: sorted(options.currencies),
  });
}
