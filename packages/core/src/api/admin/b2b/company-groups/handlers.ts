import { assertSalesCompany, enrichSalesContext, withSalesFilter } from "../../../../sales-scope";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { z } from "@medusajs/framework/zod";
import { core, pagination } from "../../../../lib/context";
import { adminAudit, body } from "../../../../lib/admin";

const groupInput = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).nullable().optional(),
    metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .strict();

const groupDateRange = z.object({
  $gte: z.string().datetime({ offset: true }).optional(),
  $lte: z.string().datetime({ offset: true }).optional(),
}).strict().refine(value => !value.$gte || !value.$lte || Date.parse(value.$gte) <= Date.parse(value.$lte), "Date range start must precede its end");
const groupDateFilters = z.object({ created_at: groupDateRange.optional(), updated_at: groupDateRange.optional() }).strict();

export async function listGroups(req: MedusaRequest, res: MedusaResponse) {
  const { limit, offset } = pagination(req.query);
  const { company_id } = body(
    z.object({ company_id: z.string().trim().min(1).max(255).optional() }).strict(),
    { body: { company_id: req.query.company_id } } as MedusaRequest,
  );
  const dates = body(groupDateFilters, { body: { created_at: req.query.created_at, updated_at: req.query.updated_at } } as MedusaRequest);
  if (company_id) await assertSalesCompany(req.scope, company_id);
  const membership = company_id ? raw(
    alias => `exists (
      select 1 from b2b_company_group_membership membership
      where membership.company_group_id = ${alias}.id
        and membership.company_id = ?
        and membership.deleted_at is null
    )`,
    [company_id],
  ) : undefined;
  const search = String(req.query.q || "").trim();
  const requestedOrder = String(req.query.order || "-created_at");
  const field = requestedOrder.replace(/^-/, "");
  if (!["name", "created_at", "updated_at"].includes(field))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Unsupported company group sort field",
    );
  const [company_groups, count] = await core(
    req.scope,
  ).listAndCountCompanyGroups(
    withSalesFilter(
      req.scope,
      {
        ...(dates.created_at && Object.keys(dates.created_at).length ? { created_at: dates.created_at } : {}),
        ...(dates.updated_at && Object.keys(dates.updated_at).length ? { updated_at: dates.updated_at } : {}),
        ...(search ? { name: { $ilike: `%${search}%` } } : {}),
        ...(membership ? { [membership.toString()]: [] } : {}),
      },
      "group",
    ),
    {
      skip: offset,
      take: limit,
      order: {
        [field]: requestedOrder.startsWith("-") ? "DESC" : "ASC",
        id: "ASC",
      },
    },
  );
  return res.json({ company_groups, count, limit, offset });
}
export async function createGroup(req: MedusaRequest, res: MedusaResponse) {
  const company_group = await core(req.scope).createCompanyGroups(
    body(groupInput, req),
  );
  return res.status(201).json({ company_group });
}
export async function getGroup(req: MedusaRequest, res: MedusaResponse) {
  return res.json({
    company_group: await core(req.scope).retrieveCompanyGroup(
      req.params.group_id,
    ),
  });
}
export async function updateGroup(req: MedusaRequest, res: MedusaResponse) {
  const svc = core(req.scope);
  await svc.retrieveCompanyGroup(req.params.group_id);
  return res.json({
    company_group: await svc.updateCompanyGroups({
      id: req.params.group_id,
      ...body(groupInput.partial(), req),
    }),
  });
}
export async function deleteGroup(req: MedusaRequest, res: MedusaResponse) {
  const svc = core(req.scope);
  await svc.retrieveCompanyGroup(req.params.group_id);
  await svc.softDeleteCompanyGroups(req.params.group_id);
  return res.status(204).send();
}
export async function listGroupCompanies(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const svc = core(req.scope);
  await svc.retrieveCompanyGroup(req.params.group_id);
  const { limit, offset } = pagination(req.query);
  const membership = raw(
    (alias) => `exists (
      select 1 from b2b_company_group_membership membership
      where membership.company_id = ${alias}.id
        and membership.company_group_id = ?
        and membership.deleted_at is null
    )`,
    [req.params.group_id],
  );
  const [companies, count] = await svc.listAndCountCompanies(
    withSalesFilter(req.scope, { [membership.toString()]: [] }, "company"),
    { take: limit, skip: offset, order: { name: "ASC", id: "ASC" } },
  );
  return res.json({
    companies: await enrichSalesContext(req.scope, companies, "company"),
    count,
    limit,
    offset,
  });
}
export async function addGroupCompanies(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const { company_ids } = body(
    z
      .object({ company_ids: z.array(z.string().min(1)).min(1).max(100) })
      .strict(),
    req,
  );
  return res.json({
    company_group: await core(req.scope).addCompaniesToGroup(
      req.params.group_id,
      company_ids,
      adminAudit(req),
    ),
  });
}
export async function removeGroupCompany(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  await core(req.scope).removeCompaniesFromGroup(
    req.params.group_id,
    [req.params.company_id],
    adminAudit(req),
  );
  return res.status(204).send();
}
