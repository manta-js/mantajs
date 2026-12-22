import { storeCompanyId } from "../extensions/store-company";
import { companyRole } from "./company-roles";
import { invitationConflictResponse } from "./invitation-error-response";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { body } from "./admin";
import { core, pagination, requireCompany } from "./context";
import { normalizeInvitationEmail, publicInvitation } from "./admission-policy";
import { deliverCompanyInvitation } from "./admission-api";

/** Team identity is Company membership; Core roles govern privileged actions. */
async function team(req: MedusaRequest, res: MedusaResponse, capability: "members.read" | "invitations.manage") {
  res.setHeader("Cache-Control", "private, no-store");
  const actor = (req as any).auth_context;
  if (actor?.actor_type !== "customer" || !actor.actor_id)
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Customer authentication required");
  const company = await requireCompany(req.scope, storeCompanyId(req), actor.actor_id, capability);
  const svc = core(req.scope);
  return { company, actorId: actor.actor_id as string, svc };
}

/** Explicit Store projection: never spread persisted invitation data. */
function invitationDTO(row: any) {
  const visible = publicInvitation(row);
  return {
    id: visible.id,
    company_id: visible.company_id,
    email: visible.email,
    status: visible.status,
    role: companyRole(visible.role),
    expires_at: visible.expires_at,
    accepted_at: visible.accepted_at,
    created_at: visible.created_at,
    updated_at: visible.updated_at,
    delivery_status: visible.delivery_status,
    delivery_attempts: visible.delivery_attempts,
  };
}

export async function companyMembers(req: MedusaRequest, res: MedusaResponse) {
  const { company, svc } = await team(req, res, "members.read");
  const { limit, offset } = pagination(req.query);
  const [rows, count] = await svc.listAndCountBuyers(
    { company_id: company.id },
    { take: limit, skip: offset, order: { created_at: "ASC", id: "ASC" } },
  );
  const ids = [...new Set(rows.map(row => row.customer_id))];
  const customers = ids.length ? await req.scope.resolve(Modules.CUSTOMER).listCustomers(
    { id: ids },
    { take: ids.length, select: ["id", "email", "first_name", "last_name"] },
  ) : [];
  const byId = new Map(customers.map(customer => [customer.id, customer]));
  const members = rows.map(row => {
    const customer = byId.get(row.customer_id);
    return {
      id: row.id, company_id: row.company_id, customer_id: row.customer_id,
      active: row.active, role: row.role ?? "member", created_at: row.created_at, updated_at: row.updated_at,
      customer: customer ? { id: customer.id, email: customer.email, first_name: customer.first_name, last_name: customer.last_name } : null,
    };
  });
  return res.json({ members, count, limit, offset });
}

async function delivered(req: MedusaRequest, result: any) {
  const delivery = await deliverCompanyInvitation(req, result);
  return { invitation: invitationDTO(delivery.invitation), token: delivery.token, invitation_url: delivery.invitation_url };
}

export async function companyTeamInvitations(req: MedusaRequest, res: MedusaResponse) {
  const { company, svc, actorId } = await team(req, res, "invitations.manage");
  if (req.method === "POST") {
    const input = body(z.object({
      email: z.string().email().max(254).transform(normalizeInvitationEmail),
      role: z.literal("member").optional(),
      expires_in_hours: z.number().int().min(1).max(168).default(72),
    }).strict(), req);
    try {
      const result = await svc.issueCompanyTeamInvitation(company.id, input.email, actorId, input.expires_in_hours, { buyer_role: input.role });
      return res.status(201).json(await delivered(req, result));
    } catch (error) { return invitationConflictResponse(error, res); }
  }
  const { limit, offset } = pagination(req.query);
  const [rows, count] = await svc.listAndCountCompanyInvitations(
    { company_id: company.id },
    { take: limit, skip: offset, order: { created_at: "DESC", id: "ASC" } },
  );
  return res.json({ invitations: rows.map(invitationDTO), count, limit, offset });
}

async function changeInvitation(req: MedusaRequest, res: MedusaResponse, action: "retry" | "revoke") {
  const { company, svc, actorId } = await team(req, res, "invitations.manage");
  body(z.object({}).strict(), req);
  // IDs from a different Company have the same response as a missing ID.
  const [invitation] = await svc.listCompanyInvitations(
    { id: req.params.invitation_id, company_id: company.id }, { take: 1 },
  );
  if (!invitation) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Invitation not found");
  if (action === "retry" && invitation.role !== "member")
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Only the merchant can renew this invitation");
  try {
    const result = await svc.changeCompanyTeamInvitation(company.id, invitation.id, action, actorId);
    return res.json(action === "retry" ? await delivered(req, result) : { invitation: invitationDTO(result.invitation) });
  } catch (error) { return invitationConflictResponse(error, res); }
}

export const retryCompanyTeamInvitation = (req: MedusaRequest, res: MedusaResponse) => changeInvitation(req, res, "retry");
export const revokeCompanyTeamInvitation = (req: MedusaRequest, res: MedusaResponse) => changeInvitation(req, res, "revoke");
