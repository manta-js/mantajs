import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { z } from "@medusajs/framework/zod";
import { assertGlobalAdminContext } from "./authorize-admin";
import { withSalesFilter } from "../sales-scope";
import { merchantInvitationList } from "./invitation-issuers";

const number = z.union([z.number(), z.string().regex(/^\d+$/)]).transform(Number);
const querySchema = z.object({
  q: z.string().trim().max(254).optional(),
  email: z.string().trim().email().max(254).transform(value => value.toLowerCase()).optional(),
  company_id: z.string().trim().min(1).max(255).optional(),
  status: z.enum(["pending", "expired", "accepted", "revoked"]).optional(),
  order: z.enum(["email", "-email", "created_at", "-created_at", "token_issued_at", "-token_issued_at", "expires_at", "-expires_at", "accepted_at", "-accepted_at", "revoked_at", "-revoked_at"]).default("-created_at"),
  limit: number.pipe(z.number().int().min(1).max(100)).default(20),
  offset: number.pipe(z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)).default(0),
}).strict();
export function invitationMonitoringQuery(req: Pick<MedusaRequest, "query">) {
  const parsed = querySchema.safeParse(req.query ?? {});
  if (!parsed.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Use valid invitation email, Company, status, sort and bounded pagination filters");
  return parsed.data;
}
const visibleFields = ["id", "company_id", "email", "status", "created_at", "updated_at", "token_issued_at", "expires_at", "created_by", "created_by_type", "last_issued_by", "last_issued_by_type", "revoked_by", "revoked_by_type", "revoked_at", "expires_in_hours", "accepted_customer_id", "accepted_at", "delivery_status", "delivery_attempts"] as const;
const deliveryCodes = new Set(["", "notifications_disabled", "accept_url_required", "notification_provider_failed"]);
/** Global read DTO is an allowlist, including only public delivery codes. */
function safeRow(row: any) {
  return { ...Object.fromEntries(visibleFields.filter(key => key in row).map(key => [key, row[key]])),
    delivery_error: deliveryCodes.has(row.delivery_error) ? row.delivery_error : null };
}
function visibleCompanies(req: MedusaRequest, filters: Record<string, any>) {
  // Company existence/deletion and the portfolio selection precede count/page.
  const exists = raw(alias => `exists (select 1 from b2b_company invitation_company where invitation_company.id = ${alias}.company_id and invitation_company.deleted_at is null)`);
  return withSalesFilter(req.scope, { ...filters, [exists.toString()]: [] }, "owned");
}
async function enrich(req: MedusaRequest, svc: any, rows: any[]) {
  if (!rows.length) return [];
  const ids = [...new Set<string>(rows.map(row => row.company_id))];
  const [companies, invitations] = await Promise.all([
    svc.listCompanies(withSalesFilter(req.scope, { id: ids }, "company"), { take: ids.length, select: ["id", "name"] }),
    merchantInvitationList(req, svc, rows.map(safeRow), true),
  ]);
  const names = new Map<string, string>(companies.map((row: { id: string; name: string }) => [row.id, row.name]));
  return invitations.map(row => ({ ...row, company: { id: row.company_id, name: names.get(row.company_id) ?? null } }));
}
/** Merchant read only: existing middleware requires native b2b_company:read. */
export async function globalInvitations(req: MedusaRequest, res: MedusaResponse) {
  assertGlobalAdminContext(req);res.setHeader("Cache-Control", "private, no-store");
  const query = invitationMonitoringQuery(req), svc: any = req.scope.resolve("b2b_core");
  const filters: Record<string, any> = {};
  if (query.company_id) {
    const companies = await svc.listCompanies(withSalesFilter(req.scope, { id: query.company_id }, "company"), { take: 1, select: ["id"] });
    if (!companies.length) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Company resource not found");
    filters.company_id = query.company_id;
  }
  if (query.q) filters.email = { $ilike: `%${query.q.replace(/[\\%_]/g, "\\$&")}%` };
  if (query.email) filters.$and = [{ email: query.email }];
  const now = new Date();
  if (query.status === "pending") Object.assign(filters, { status: "pending", expires_at: { $gt: now } });
  else if (query.status === "expired") filters.$or = [{ status: "expired" }, { status: "pending", expires_at: { $lte: now } }];
  else if (query.status) filters.status = query.status;
  const field = query.order.replace(/^-/, ""), direction = query.order.startsWith("-") ? "DESC" : "ASC";
  const [rows, count] = await svc.listAndCountCompanyInvitations(visibleCompanies(req, filters), { take: query.limit, skip: query.offset, order: { [field]: direction, id: "ASC" } });
  return res.json({ invitations: await enrich(req, svc, rows), count, limit: query.limit, offset: query.offset });
}
export async function globalInvitation(req: MedusaRequest, res: MedusaResponse) {
  assertGlobalAdminContext(req);res.setHeader("Cache-Control", "private, no-store");
  if (typeof req.params.id !== "string" || !req.params.id || req.params.id.length > 255) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid invitation ID");
  const svc: any = req.scope.resolve("b2b_core");
  const [row] = await svc.listCompanyInvitations(visibleCompanies(req, { id: req.params.id }), { take: 1 });
  if (!row) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Invitation resource not found");
  const [invitation] = await enrich(req, svc, [row]);
  return res.json({ invitation });
}
