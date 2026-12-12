import { effectiveAdmissionSettings } from "./invitation-configuration";
import { invitationEmailContent, invitationEmailFrom } from "../emails";
import { assertSalesCompany } from "../sales-scope";
import { invitationConflictResponse } from "./invitation-error-response";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { body } from "./admin";
import { pagination } from "./context";
import { assertGlobalAdminContext } from "./authorize-admin";
import { normalizeInvitationEmail, publicAdmission, publicInvitation, tokenHash } from "./admission-policy";
import { registerCompanyWorkflow } from "../workflows/company-registration";
import { grantCompanyBuyerWorkflow } from "../workflows/company-buyer";
import { merchantInvitationList } from "./invitation-issuers";
const core = (req: MedusaRequest): any => req.scope.resolve("b2b_core");
const email = z.string().email().max(254).transform(normalizeInvitationEmail);
const address = z.object({ address_1: z.string().trim().min(1).max(200), address_2: z.string().max(200).optional(), city: z.string().trim().min(1).max(100), postal_code: z.string().trim().min(1).max(30), country_code: z.string().regex(/^[a-z]{2}$/), province: z.string().max(100).optional() }).strict();
export const admissionRequestSchema = z.object({ legal_name: z.string().trim().min(1).max(200), vat_number: z.string().trim().max(50).optional(), country_code: z.string().regex(/^[a-z]{2}$/), currency_code: z.string().regex(/^[a-z]{3}$/), contact: z.object({ first_name: z.string().trim().min(1).max(100), last_name: z.string().trim().min(1).max(100), email, phone: z.string().max(50).optional() }).strict(), billing_address: address }).strict();
async function customer(req: MedusaRequest) {
  const auth = (req as any).auth_context;
  if (auth?.actor_type !== "customer" || !auth.actor_id) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Customer authentication required");
  const result = await req.scope.resolve(Modules.CUSTOMER).retrieveCustomer(auth.actor_id);
  if (!result?.email) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Customer unavailable");
  return { ...result, email: result.email };
}
const noStore = (res: MedusaResponse) => res.setHeader("Cache-Control", "private, no-store");
export async function storeAdmissionRequests(req: MedusaRequest, res: MedusaResponse) {
  noStore(res);
  const actor = await customer(req), svc = core(req);
  if (req.method === "POST") {
    const input = body(admissionRequestSchema, req);
    if (input.contact.email !== normalizeInvitationEmail(actor.email)) throw new MedusaError(MedusaError.Types.FORBIDDEN, "Use the signed-in contact email");
    return submitStoreAdmission(req, res, input, actor.id);
  }
  const { limit, offset } = pagination(req.query);
  const [rows, count] = await svc.listAndCountAdmissionRequests({ customer_id: actor.id }, { take: limit, skip: offset, order: { created_at: "DESC", id: "ASC" } });
  return res.json({ admission_requests: rows.map(publicAdmission), count, limit, offset });
}
/** Internal adapter: every caller supplies the native authenticated Customer ID. */
export async function submitStoreAdmission(req: MedusaRequest, res: MedusaResponse, input: any, customerId: string) {
  const { result } = await registerCompanyWorkflow(req.scope).run({ input: {
    name: input.legal_name, currency_code: input.currency_code, billing_address: input.billing_address,
    customer_id: customerId, admission_command: "submit", admission_payload: input,
  } });
  noStore(res);
  return res.status(result.company ? 201 : 202).json({ ...result, admission_request: publicAdmission(result.admission_request) });
}
export async function storeAdmissionSettings(req: MedusaRequest, res: MedusaResponse) {
  noStore(res);
  const config = await settings(req);
  return res.json({ admission_settings: { registration_mode: config.registration_mode, invitations_enabled: config.invitations_enabled } });
}
export async function storeAdmissionRequest(req: MedusaRequest, res: MedusaResponse) {
  noStore(res);
  const actor = await customer(req);
  const [row] = await core(req).listAdmissionRequests({ id: req.params.id, customer_id: actor.id }, { take: 1 });
  if (!row) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Admission request not found");
  return res.json({ admission_request: publicAdmission(row) });
}
export async function acceptCompanyInvitation(req: MedusaRequest, res: MedusaResponse) {
  noStore(res);
  const actor = await customer(req);
  const { token } = body(z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict(), req);
  try {
    const [invitation] = await core(req).listCompanyInvitations({ token_hash: tokenHash(token) }, { take: 1 });
    if (!invitation) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Invitation not found");
    await grantCompanyBuyerWorkflow(req.scope).run({ input: { company_id: invitation.company_id, customer_id: actor.id, actor_id: actor.id, actor_type: "customer", origin: "store", validate_only: true } });
    return res.json(await core(req).acceptCompanyInvitation(token, { id: actor.id, email: actor.email }));
  }
  catch (error) {
    if (error instanceof MedusaError && error.type === MedusaError.Types.NOT_ALLOWED) return res.status(410).json({ type: "invitation_unavailable", message: "Invitation expired, revoked or already accepted" });
    throw error;
  }
}
const admissionListQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  q: z.string().trim().max(200).optional(),
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  order: z.enum(["created_at", "-created_at", "updated_at", "-updated_at", "status", "-status"]).default("-created_at"),
}).strict();
export async function adminAdmissionRequests(req: MedusaRequest, res: MedusaResponse) {
  assertGlobalAdminContext(req); noStore(res);
  const input = body(admissionListQuery, { body: req.query ?? {} } as MedusaRequest);
  const filters: Record<string, unknown> = input.status ? { status: input.status } : {};
  if (input.q) {
    const term = `%${input.q.replace(/[\\%_]/g, "\\$&")}%`;
    const predicate = raw(alias => `(
      ${alias}.payload->>'legal_name' ilike ?
      or concat_ws(' ', ${alias}.payload->'contact'->>'first_name', ${alias}.payload->'contact'->>'last_name') ilike ?
    )`, [term, term]);
    filters[predicate.toString()] = [];
  }
  const field = input.order.replace(/^-/, ""), direction = input.order.startsWith("-") ? "DESC" : "ASC";
  const [rows, count] = await core(req).listAndCountAdmissionRequests(filters, { take: input.limit, skip: input.offset, order: { [field]: direction, id: "ASC" } });
  return res.json({ admission_requests: rows, count, limit: input.limit, offset: input.offset });
}
export async function adminAdmissionRequest(req: MedusaRequest, res: MedusaResponse) {
  assertGlobalAdminContext(req); noStore(res);
  return res.json({ admission_request: await core(req).retrieveAdmissionRequest(req.params.id) });
}
export async function settings(req: MedusaRequest) {
  const [row] = await core(req).listAdmissionSettings({ id: "default" }, { take: 1 });
  return effectiveAdmissionSettings(row);
}
export async function deliverCompanyInvitation(req: MedusaRequest, result: any) {
  if (!result.invitation) return result;
  const config = await settings(req);
  let invitation_url: string | null = null;
  if (config.accept_url && result.token) { const url = new URL(config.accept_url); url.searchParams.set("token", result.token); invitation_url = url.href; }
  let delivery = { delivery_status: "not_sent", delivery_error: config.enabled ? "accept_url_required" : "notifications_disabled" };
  if (config.enabled && invitation_url) {
    let from: string | undefined;
    try {
      from = invitationEmailFrom();
    } catch { delivery = { delivery_status: "failed", delivery_error: "sender_configuration_invalid" }; }
    if (delivery.delivery_status !== "failed") {
      let content: Awaited<ReturnType<typeof invitationEmailContent>> | undefined;
      let notification: any;
      try {
        const company = await core(req).retrieveCompany(result.invitation.company_id);
        content = await invitationEmailContent({ companyName: company.name, invitationUrl: invitation_url, expiresAt: new Date(result.invitation.expires_at).toISOString() });
        notification = req.scope.resolve(Modules.NOTIFICATION);
        if (typeof notification?.createNotifications !== "function") throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Notification service unavailable");
      } catch { delivery = { delivery_status: "failed", delivery_error: "notification_preparation_failed" }; }
      if (delivery.delivery_status !== "failed" && content) {
        try {
          await notification.createNotifications({ ...(from ? { from } : {}), to: result.invitation.email, channel: "email", template: "manta-company-invitation", content, data: { invitation_id: result.invitation.id, company_id: result.invitation.company_id, expires_at: result.invitation.expires_at } });
          delivery = { delivery_status: "sent", delivery_error: "" };
        } catch { delivery = { delivery_status: "failed", delivery_error: "notification_provider_failed" }; }
      }
    }
  }
  const recorded = await core(req).recordInvitationDeliveryAtomic(
    result.invitation.id, tokenHash(result.token), delivery, !!(config.enabled && invitation_url),
  );
  if (!recorded.applied)
    throw new MedusaError(MedusaError.Types.CONFLICT, "Invitation changed during delivery. Refresh the invitation before sharing a link.");
  return { ...result, invitation: publicInvitation(recorded.invitation), invitation_url };
}
export async function approveAdmission(req: MedusaRequest, res: MedusaResponse) {
  assertGlobalAdminContext(req); noStore(res);
  const input = body(z.object({ company_id: z.string().min(1).optional() }).strict(), req);
  const request = await core(req).retrieveAdmissionRequest(req.params.id);
  // A pending request may outlive its native Customer. Never approve an orphan
  // membership merely because the request retained the historical actor ID.
  await req.scope.resolve(Modules.CUSTOMER).retrieveCustomer(request.customer_id);
  if (input.company_id) {
    await grantCompanyBuyerWorkflow(req.scope).run({ input: {
      company_id: input.company_id, customer_id: request.customer_id,
      actor_id: req.auth_context.actor_id, actor_type: "user", origin: "admin", validate_only: true,
    } });
  } else {
    await registerCompanyWorkflow(req.scope).run({ input: {
      name: request.payload.legal_name, currency_code: request.payload.currency_code,
      billing_address: request.payload.billing_address, customer_id: request.customer_id,
      validate_only: true,
    } });
  }
  const result = await core(req).reviewAdmissionRequest(req.params.id, { ...input, decision: "approve", actor: req.auth_context.actor_id });
  return res.json(result);
}
export async function rejectAdmission(req: MedusaRequest, res: MedusaResponse) {
  assertGlobalAdminContext(req); noStore(res);
  const { reason } = body(z.object({ reason: z.string().trim().min(1).max(2000) }).strict(), req);
  return res.json(await core(req).reviewAdmissionRequest(req.params.id, { decision: "reject", reason, actor: req.auth_context.actor_id }));
}
export async function companyInvitations(req: MedusaRequest, res: MedusaResponse) {
  assertGlobalAdminContext(req); noStore(res);
  await assertSalesCompany(req.scope, req.params.company_id);
  const svc = core(req);
  await svc.retrieveCompany(req.params.company_id);
  if (req.method === "POST") {
    const input = body(z.object({ email, role: z.enum(["admin", "employee"]).default("admin"), expires_in_hours: z.number().int().min(1).max(168).default(72) }).strict(), req);
    try {
      return res.status(201).json(await deliverCompanyInvitation(req, await svc.issueCompanyInvitation(req.params.company_id, input.email, req.auth_context.actor_id, input.expires_in_hours, { buyer_role: input.role })));
    } catch (error) { return invitationConflictResponse(error, res); }
  }
  const { limit, offset } = pagination(req.query);
  const query = req.query || {}, filters: Record<string, any> = { company_id: req.params.company_id };
  if (query.q !== undefined) {
    if (typeof query.q !== "string" || query.q.length > 254) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Use an invitation email search of at most 254 characters");
    const search = query.q.trim().replace(/[\\%_]/g, "\\$&");
    if (search) filters.email = { $ilike: `%${search}%` };
  }
  if (query.status !== undefined && query.status !== "") {
    if (typeof query.status !== "string") throw new MedusaError(MedusaError.Types.INVALID_DATA, "Unknown invitation status");
    const now = new Date();
    if (query.status === "pending") Object.assign(filters, { status: "pending", expires_at: { $gt: now } });
    else if (query.status === "expired") filters.$or = [{ status: "expired" }, { status: "pending", expires_at: { $lte: now } }];
    else if (["accepted", "revoked"].includes(String(query.status))) filters.status = query.status;
    else throw new MedusaError(MedusaError.Types.INVALID_DATA, "Unknown invitation status");
  }
  const requested = query.order ?? "-created_at";
  if (typeof requested !== "string") throw new MedusaError(MedusaError.Types.INVALID_DATA, "Unsupported invitation sort field");
  const field = requested.replace(/^-/, ""), direction = requested.startsWith("-") ? "DESC" : "ASC";
  if (!["email", "created_at", "token_issued_at", "expires_at", "accepted_at", "revoked_at"].includes(field))
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Unsupported invitation sort field");
  // Search and effective status are part of the database selection before count
  // and paging; expired pending rows cannot leak onto a Pending result page.
  const [rows, count] = await svc.listAndCountCompanyInvitations(filters, { take: limit, skip: offset, order: { [field]: direction, id: "ASC" } });
  return res.json({ invitations: await merchantInvitationList(req, svc, rows), count, limit, offset });
}
export async function revokeInvitation(req: MedusaRequest, res: MedusaResponse) {
  assertGlobalAdminContext(req); noStore(res);
  body(z.object({}).strict(), req);
  const result = await core(req).changeCompanyInvitation(req.params.id, "revoke", req.auth_context.actor_id);
  return res.json({ invitation: publicInvitation(result.invitation) });
}
export async function retryInvitation(req: MedusaRequest, res: MedusaResponse) {
  assertGlobalAdminContext(req); noStore(res);
  body(z.object({}).strict(), req);
  try {
    return res.json(await deliverCompanyInvitation(req, await core(req).changeCompanyInvitation(req.params.id, "retry", req.auth_context.actor_id)));
  } catch (error) { return invitationConflictResponse(error, res); }
}
export async function admissionSettings(req: MedusaRequest, res: MedusaResponse) {
  assertGlobalAdminContext(req); noStore(res);
  if (req.method === "POST") {
    const input = body(z.object({ registration_mode: z.enum(["review", "immediate", "invitation_only"]).optional(), invitations_enabled: z.boolean().optional(), enabled: z.boolean(), accept_url: z.string().url().max(2048).nullable().optional() }).strict(), req);
    await core(req).saveAdmissionSettings(input);
  }
  return res.json({ admission_settings: await settings(req) });
}
