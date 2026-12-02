import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { core } from "./context";
import type { B2BAudit } from "../extensions/events";
import { grantCompanyBuyerWorkflow } from "../workflows/company-buyer";
import {
  companyFields,
  enrichCompanyCounts,
  normalizeCompanySearch,
  type DirectoryQuery,
} from "./company-directory";

/** Business-event attribution for authenticated Admin routes. */
export function adminAudit(req: MedusaRequest): B2BAudit {
  const id = (req as any).auth_context?.actor_id;
  return typeof id === "string" && id
    ? { actor: { type: "user", id }, origin: "admin" }
    : { origin: "admin" };
}

export function body<T>(schema: z.ZodType<T>, req: MedusaRequest): T {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      result.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; "),
    );
  return result.data;
}
const companySchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
    slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/),
    currency_code: z
      .string()
      .regex(/^[a-z]{3}$/)
      .default("eur"),
    status: z.enum(["active", "suspended"]).default("active"),
  })
  .strict();
const companyUpdateSchema = companySchema.partial().extend({
  currency_code: z
    .string()
    .regex(/^[a-z]{3}$/)
    .optional(),
  status: z.enum(["active", "suspended"]).optional(),
});
const addressSchema = z
  .object({
    kind: z.enum(["billing", "shipping"]),
    label: z.string().trim().min(1).max(100),
    first_name: z.string().default(""),
    last_name: z.string().default(""),
    company: z.string().default(""),
    address_1: z.string().trim().min(1).max(200),
    address_2: z.string().nullable().optional(),
    city: z.string().trim().min(1),
    postal_code: z.string().trim().min(1),
    country_code: z.string().regex(/^[a-z]{2}$/),
    province: z.string().nullable().optional(),
    phone: z.string().nullable().optional(),
  })
  .strict();
const addressUpdateSchema = addressSchema.partial().extend({
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  company: z.string().optional(),
});
const billingSchema = addressSchema
  .omit({ kind: true })
  .extend({ label: z.string().trim().min(1).max(100).default("Billing") });
function invalid(message: string): never {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
}
function pagination(req: MedusaRequest) {
  const query = req.query || {};
  const limit = Number(query.limit ?? 100),
    offset = Number(query.offset ?? 0);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isInteger(offset) ||
    offset < 0
  )
    invalid("Use a limit between 1 and 100 and a non-negative offset");
  return { limit, offset };
}
async function assertBillingAvailable(
  svc: ReturnType<typeof core>,
  companyId: string,
  currentId?: string,
) {
  const existing = await svc.listCompanyAddresses(
    { company_id: companyId, kind: "billing" },
    { take: 2 },
  );
  if (existing.some((a) => a.id !== currentId))
    invalid(
      "This company already has a billing address. Edit its existing billing address instead.",
    );
}
export async function companies(req: MedusaRequest, res: MedusaResponse) {
  const svc = core(req.scope);
  if (req.method === "GET") {
    const { limit, offset } = pagination(req);
    const query = req.query || {},
      filters: Record<string, unknown> = {};
    if (query.status) {
      if (!["active", "suspended"].includes(String(query.status)))
        invalid("Unknown company status");
      filters.status = query.status;
    }
    for (const field of ["currency_code", "country_code", "city"]) {
      if (query[field]) filters[field] = String(query[field]).trim();
    }
    if (query.q) filters.q = normalizeCompanySearch(String(query.q));
    const requested = String(query.order || "-created_at"),
      direction = requested.startsWith("-") ? "DESC" : "ASC";
    const field = requested.replace(/^-/, "");
    if (
      ![
        "name",
        "slug",
        "status",
        "currency_code",
        "created_at",
        "updated_at",
      ].includes(field)
    )
      invalid("Unsupported company sort field");
    const directory = req.scope.resolve(
      ContainerRegistrationKeys.QUERY,
    ) as DirectoryQuery;
    const searchQuery = {
      entity: "b2b_company",
      fields: [...companyFields, "country_code", "city"],
      filters,
      pagination: {
        skip: offset,
        take: limit,
        ...(filters.q && !query.order
          ? {}
          : { order: { [field]: direction, id: "ASC" } }),
      },
      search_options: {
        count: "exact",
        typo_tolerance: false,
        match_strategy: "all",
      },
    };
    let result = await directory.search(searchQuery);
    const term = String(filters.q || "");
    // Postgres typo matching adds a broad similarity OR to the all-terms match.
    // Preserve precise matches first; contact identifiers must never become fuzzy.
    const fuzzyName = /\p{L}/u.test(term) && !term.includes("@");
    if (fuzzyName && result.search_result.metadata.count === 0) {
      result = await directory.search({
        ...searchQuery,
        search_options: { ...searchQuery.search_options, typo_tolerance: true },
      });
    }
    const count = result.search_result.metadata.count;
    const companies = await enrichCompanyCounts(
      req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION),
      result.data,
    );
    return res.json({ companies, count, offset, limit });
  }
  const data = body(
    companySchema.extend({ billing_address: billingSchema.optional() }),
    req,
  );
  return res
    .status(201)
    .json({ company: await svc.createCompanyWithBilling(data, adminAudit(req)) });
}
export async function company(req: MedusaRequest, res: MedusaResponse) {
  const svc = core(req.scope),
    id = req.params.company_id;
  const company = await svc.retrieveCompany(id);
  if (req.method === "GET") return res.json({ company });
  return res.json({
    company: await svc.updateCompany(
      id,
      body(companyUpdateSchema, req),
      adminAudit(req),
    ),
  });
}
export async function billingAddress(req: MedusaRequest, res: MedusaResponse) {
  const svc = core(req.scope),
    companyId = req.params.company_id;
  await svc.retrieveCompany(companyId);
  if (req.method === "GET") {
    const [address] = await svc.listCompanyAddresses(
      { company_id: companyId, kind: "billing" },
      { take: 1 },
    );
    return res.json({ address: address || null });
  }
  return res.json({
    address: await svc.saveBillingAddress(
      companyId,
      body(billingSchema, req),
      adminAudit(req),
    ),
  });
}
export async function addresses(req: MedusaRequest, res: MedusaResponse) {
  const svc = core(req.scope),
    company_id = req.params.company_id;
  await svc.retrieveCompany(company_id);
  if (req.method === "GET") {
    const { limit, offset } = pagination(req),
      kind = req.query?.kind;
    if (kind && kind !== "billing" && kind !== "shipping")
      invalid("Unknown address kind");
    const [addresses, count] = await svc.listAndCountCompanyAddresses(
      { company_id, ...(kind ? { kind } : {}) },
      { take: limit, skip: offset, order: { created_at: "ASC" } },
    );
    return res.json({ addresses, count, limit, offset });
  }
  const data = body(addressSchema, req);
  if (data.kind === "billing") await assertBillingAvailable(svc, company_id);
  return res.status(201).json({
    address: await svc.saveCompanyAddress(
      company_id,
      data,
      undefined,
      adminAudit(req),
    ),
  });
}
export async function address(req: MedusaRequest, res: MedusaResponse) {
  const svc = core(req.scope),
    id = req.params.address_id;
  const existing = await svc.retrieveCompanyAddress(id);
  if (existing.company_id !== req.params.company_id)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Address not found");
  if (req.method === "DELETE") {
    if (existing.kind === "billing")
      invalid("Edit the company billing address instead of deleting it");
    await svc.removeCompanyStoreAddress(
      req.params.company_id,
      id,
      adminAudit(req),
    );
    return res.status(204).send();
  }
  const data = body(addressUpdateSchema, req);
  if (existing.kind === "billing" && data.kind === "shipping")
    invalid("The billing address cannot be changed into a shipping address");
  if (data.kind === "billing")
    await assertBillingAvailable(svc, req.params.company_id, id);
  return res.json({
    address: await svc.saveCompanyAddress(
      req.params.company_id,
      data,
      id,
      adminAudit(req),
    ),
  });
}
export async function buyers(req: MedusaRequest, res: MedusaResponse) {
  const svc = core(req.scope),
    company_id = req.params.company_id;
  await svc.retrieveCompany(company_id);
  if (req.method === "GET") {
    const { limit, offset } = pagination(req);
    const [rows, count] = await svc.listAndCountBuyers(
      { company_id, active: true },
      { take: limit, skip: offset, order: { created_at: "ASC" } },
    );
    const customers = rows.length
      ? await req.scope.resolve(Modules.CUSTOMER).listCustomers(
          { id: rows.map((b) => b.customer_id) },
          {
            take: rows.length,
            select: ["id", "email", "first_name", "last_name"],
          },
        )
      : [];
    const byId = new Map(customers.map((c: any) => [c.id, c]));
    return res.json({
      buyers: rows.map((row) => ({
        ...row,
        customer: byId.get(row.customer_id) || null,
      })),
      count,
      limit,
      offset,
    });
  }
  const { customer_id } = body(
    z.object({ customer_id: z.string().min(1) }).strict(),
    req,
  );
  // Company/Customer existence, extension validators and the single native hook
  // run before the membership is written. The actor comes from the session only.
  const audit = adminAudit(req);
  const { result: buyer } = await grantCompanyBuyerWorkflow(req.scope).run({
    input: {
      company_id,
      customer_id,
      actor_id: audit.actor?.id ?? null,
      actor_type: "user",
      origin: "admin",
    },
  });
  return res.status(201).json({ buyer });
}
export async function revoke(req: MedusaRequest, res: MedusaResponse) {
  const svc = core(req.scope),
    company_id = req.params.company_id,
    customer_id = req.params.customer_id;
  await svc.retrieveCompany(company_id);
  await svc.revokeBuyer(company_id, customer_id, adminAudit(req));
  return res.status(204).send();
}
export async function salesRepresentatives(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const svc = core(req.scope),
    company_id = req.params.company_id;
  await svc.retrieveCompany(company_id);
  if (req.method === "GET") {
    const { limit, offset } = pagination(req);
    const [rows, count] = await svc.listAndCountSalesRepresentatives(
      { company_id },
      { take: limit, skip: offset, order: { created_at: "ASC" } },
    );
    const users = rows.length
      ? await req.scope.resolve(Modules.USER).listUsers(
          { id: rows.map((r) => r.user_id) },
          {
            take: rows.length,
            select: ["id", "email", "first_name", "last_name"],
          },
        )
      : [];
    const byId = new Map(users.map((user: any) => [user.id, user]));
    return res.json({
      sales_representatives: rows.map((row) => ({
        ...row,
        user: byId.get(row.user_id) || null,
      })),
      count,
      limit,
      offset,
    });
  }
  const { user_id } = body(
    z.object({ user_id: z.string().min(1) }).strict(),
    req,
  );
  await req.scope.resolve(Modules.USER).retrieveUser(user_id);
  const [existing] = await svc.listSalesRepresentatives({
    company_id,
    user_id,
  });
  return res.status(existing ? 200 : 201).json({
    sales_representative:
      existing ||
      (await svc.createSalesRepresentatives({ company_id, user_id })),
  });
}
export async function removeSalesRepresentative(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const svc = core(req.scope),
    company_id = req.params.company_id,
    user_id = req.params.user_id;
  await svc.retrieveCompany(company_id);
  const rows = await svc.listSalesRepresentatives({ company_id, user_id });
  if (rows.length)
    await svc.softDeleteSalesRepresentatives(rows.map((row) => row.id));
  return res.status(204).send();
}
