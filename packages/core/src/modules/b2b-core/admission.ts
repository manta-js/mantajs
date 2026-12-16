import { companyRole, assertCompanyCapability } from "../../lib/company-roles";
import { effectiveAdmissionSettings } from "../../lib/invitation-configuration";
import { MedusaError } from "@medusajs/framework/utils";
import { randomUUID } from "node:crypto";
import { admissionFingerprint, assertInvitationAcceptance, invitationToken, normalizeInvitationEmail, tokenHash, assertInvitationIssuance } from "../../lib/admission-policy";

const conflict = (message: string): never => { throw new MedusaError(MedusaError.Types.CONFLICT, message); };
export type InvitationActor = { id: string; type: "user" | "customer" };
const service = (owner: any, name: string) => owner.__container__[name];
const one = async (owner: any, name: string, filters: any, context: any) => (await service(owner, name).list(filters, { take: 1 }, context))[0];
async function lock(owner: any, table: string, id: string, context: any) {
  // Table names are fixed call-site literals, never request inputs.
  if (!["b2b_admission_request", "b2b_company_invitation", "b2b_company"].includes(table)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Unknown admission lock table");
  const rows = await context.transactionManager.execute(`select id from "${table}" where id = ? and deleted_at is null for update`, [id]);
  if (!rows.length) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Resource not found");
}
async function activeCompany(owner: any, id: string, context: any) {
  await lock(owner, "b2b_company", id, context);
  const company = await one(owner, "b2bCompanyService", { id }, context);
  if (company.status !== "active") throw new MedusaError(MedusaError.Types.FORBIDDEN, "Company is suspended");
  return company;
}
/** Caller must already hold the Company row lock used by revokeBuyer. */
async function requireInvitationManager(owner: any, companyId: string, customerId: string, context: any) {
  const rows = await service(owner, "b2bBuyerService").list({ company_id: companyId, customer_id: customerId, active: true }, { take: 1 }, context);
  const buyer = rows.find((row: any) => row.company_id === companyId && row.customer_id === customerId && row.active === true);
  if (!buyer)
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Company access is not available");
  assertCompanyCapability(buyer.role, "invitations.manage");
}
async function admissionSettings(owner: any, context: any) {
  // Serialize policy reads with settings changes, including the absent default row.
  await context.transactionManager.execute("select pg_advisory_xact_lock(hashtextextended(?, 0))", ["b2b-admission-settings"]);
  return effectiveAdmissionSettings(await one(owner, "b2bAdmissionSettingService", { id: "default" }, context));
}
async function createInvitation(owner: any, companyId: string, email: string, actor: InvitationActor, hours: number, context: any) {
  const normalized = normalizeInvitationEmail(email);
  const existing = await service(owner, "b2bCompanyInvitationService").list({ company_id: companyId, email: normalized, status: "pending" }, { take: null }, context);
  for (const previous of existing) {
    if (new Date(previous.expires_at).getTime() > Date.now()) conflict("A pending invitation already exists; retry or revoke it");
    await service(owner, "b2bCompanyInvitationService").update([{ id: previous.id, status: "expired" }], context);
  }
  const secret = invitationToken(), issuedAt = new Date();
  const [invitation] = await service(owner, "b2bCompanyInvitationService").create([{
    company_id: companyId, email: normalized, role: companyRole(context.buyer_role), token_hash: secret.hash, token_issued_at: issuedAt, status: "pending",
    expires_at: new Date(issuedAt.getTime() + hours * 3600000), expires_in_hours: hours,
    created_by: actor.id, created_by_type: actor.type, last_issued_by: actor.id, last_issued_by_type: actor.type,
    delivery_status: "not_sent", delivery_attempts: 0,
  }], context);
  return { invitation: await owner.baseRepository_.serialize(invitation), token: secret.token };
}
export async function submitAdmission(owner: any, payload: any, customerId: string, context: any) {
  const config = await admissionSettings(owner, context);
  if (config.registration_mode === "invitation_only") throw new MedusaError(MedusaError.Types.FORBIDDEN, "Company registration is by merchant invitation only");
  const fingerprint = admissionFingerprint(payload);
  await context.transactionManager.execute("select pg_advisory_xact_lock(hashtextextended(?, 0))", [`b2b-admission:${fingerprint}`]);
  const existing = await one(owner, "b2bAdmissionRequestService", { fingerprint, status: "pending" }, context);
  if (existing) conflict("A request for this company is already awaiting review");
  if (config.registration_mode === "immediate") {
    const admitted = await one(owner, "b2bAdmissionRequestService", { fingerprint, status: "approved" }, context);
    if (admitted) conflict("This company was already admitted; ask the merchant for an invitation");
    let company = await owner.registerCompanyForCustomer({
      name: payload.legal_name, slug: `company-${randomUUID()}`, currency_code: payload.currency_code,
      customer_id: customerId,
      metadata: { legal_name: payload.legal_name, vat_number: payload.vat_number ?? null, country_code: payload.country_code },
      billing_address: { ...payload.billing_address, first_name: payload.contact.first_name, last_name: payload.contact.last_name, phone: payload.contact.phone ?? null },
    }, context);
    await context.transactionManager.flush();
    company = await one(owner, "b2bCompanyService", { id: company.id }, context);
    const [buyer] = await owner.listBuyers({ company_id: company.id, customer_id: customerId, active: true }, { take: 1 }, context);
    const [request] = await service(owner, "b2bAdmissionRequestService").create([{ customer_id: customerId, fingerprint, payload, status: "approved", company_id: company.id, reviewed_at: new Date() }], context);
    return { admission_request: await owner.baseRepository_.serialize(request), company: await owner.baseRepository_.serialize(company), buyer };
  }
  const [request] = await service(owner, "b2bAdmissionRequestService").create([{ customer_id: customerId, fingerprint, payload, status: "pending" }], context);
  return { admission_request: await owner.baseRepository_.serialize(request) };
}
export async function reviewAdmission(owner: any, id: string, input: { decision: string; actor: string; company_id?: string; reason?: string }, context: any) {
  await lock(owner, "b2b_admission_request", id, context);
  const request = await one(owner, "b2bAdmissionRequestService", { id }, context);
  if (request.status !== "pending") conflict("This request has already been reviewed");
  const decision = { reviewed_by: input.actor, reviewed_at: new Date() };
  if (input.decision === "reject") {
    const [updated] = await service(owner, "b2bAdmissionRequestService").update([{ id, status: "rejected", reason: input.reason, ...decision }], context);
    return { admission_request: await owner.baseRepository_.serialize(updated) };
  }
  if (input.decision !== "approve") conflict("Unknown admission decision");
  const payload = request.payload;
  await context.transactionManager.execute("select pg_advisory_xact_lock(hashtextextended(?, 0))", [`b2b-admission:${request.fingerprint}`]);
  let company;
  if (input.company_id) company = await activeCompany(owner, input.company_id, context);
  else {
    const admitted = await one(owner, "b2bAdmissionRequestService", { fingerprint: request.fingerprint, status: "approved" }, context);
    if (admitted) conflict("This company was already admitted; explicitly select its existing Company");
    company = await owner.createCompanyWithBilling_({
      name: payload.legal_name, slug: `company-${randomUUID()}`, currency_code: payload.currency_code,
      metadata: { legal_name: payload.legal_name, vat_number: payload.vat_number ?? null, country_code: payload.country_code, admission_request_id: id },
      billing_address: { ...payload.billing_address, first_name: payload.contact.first_name, last_name: payload.contact.last_name, phone: payload.contact.phone ?? null },
    }, { actor: { type: "user", id: input.actor }, origin: "admin" }, context);
    // Persist the Company before grantBuyer acquires its row lock, without
    // committing or leaving this admission transaction.
    await context.transactionManager.flush();
    // Re-read the persisted entity in the same transaction so database defaults
    // (notably status) are hydrated. The creation helper returned a pre-flush DTO.
    company = await one(owner, "b2bCompanyService", { id: company.id }, context);
  }
  const buyer = await owner.grantBuyer(company.id, request.customer_id, {
    ...context, buyer_role: input.company_id ? "member" : "admin", actor: { type: "user", id: input.actor }, origin: "admin",
  });
  const [updated] = await service(owner, "b2bAdmissionRequestService").update([{ id, status: "approved", company_id: company.id, ...decision }], context);
  return { admission_request: await owner.baseRepository_.serialize(updated), company: await owner.baseRepository_.serialize(company), buyer };
}
export async function issueInvitation(owner: any, companyId: string, email: string, actor: string, hours: number, context: any, teamCustomerId?: string) {
  assertInvitationIssuance(await admissionSettings(owner, context));
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invitation expiry must be 1–168 hours");
  await activeCompany(owner, companyId, context);
  if (teamCustomerId !== undefined) {
    await requireInvitationManager(owner, companyId, teamCustomerId, context);
    if (context.buyer_role !== undefined && context.buyer_role !== "member")
      throw new MedusaError(MedusaError.Types.FORBIDDEN, "Team invitations grant Member access only");
    context = { ...context, buyer_role: "member" };
  } else if (context.buyer_role == null) {
    // The Company lock serializes issuance with acceptance, role updates and
    // revocation. A live invitation can reserve the first administrator slot.
    const administrator = await one(owner, "b2bBuyerService", {
      company_id: companyId, active: true, role: "admin",
    }, context);
    const reserved = administrator || await one(owner, "b2bCompanyInvitationService", {
      company_id: companyId, role: "admin", status: "pending", expires_at: { $gt: new Date() },
    }, context);
    context = { ...context, buyer_role: reserved ? "member" : "admin" };
  }
  return createInvitation(owner, companyId, email, { id: actor, type: teamCustomerId !== undefined ? "customer" : "user" }, hours, context);
}
export async function changeInvitation(owner: any, id: string, action: "retry" | "revoke", context: any, team?: { company_id: string; customer_id: string }, actor?: InvitationActor) {
  if (action !== "retry" && action !== "revoke") conflict("Unknown invitation action");
  if (action === "retry") assertInvitationIssuance(await admissionSettings(owner, context));
  const candidate = await context.transactionManager.execute("select company_id from b2b_company_invitation where id = ? and deleted_at is null", [id]);
  if (!candidate.length) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Invitation not found");
  if (team && candidate[0].company_id !== team.company_id) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Invitation not found");
  // Revocation must remain possible while the Company is suspended.
  if (action === "revoke" && !team) await lock(owner, "b2b_company", candidate[0].company_id, context);
  else await activeCompany(owner, candidate[0].company_id, context);
  if (team) await requireInvitationManager(owner, candidate[0].company_id, team.customer_id, context);
  await lock(owner, "b2b_company_invitation", id, context);
  const previous = await one(owner, "b2bCompanyInvitationService", { id }, context);
  if (team && action === "retry" && previous.role !== "member")
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Only the merchant can renew this invitation");
  if (previous.status === "accepted") conflict("An accepted invitation cannot be reused or revoked; revoke its Buyer separately");
  const acting = team ? { id: team.customer_id, type: "customer" as const } : actor;
  if (!acting?.id || !["user", "customer"].includes(acting.type)) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Invitation actor required");
  if (action === "revoke") {
    // Repeated revocations retain the actor and time of the effective change.
    if (previous.status === "revoked") return { invitation: await owner.baseRepository_.serialize(previous) };
    const [invitation] = await service(owner, "b2bCompanyInvitationService").update([{ id, status: "revoked", revoked_by: acting.id, revoked_by_type: acting.type, revoked_at: new Date() }], context);
    return { invitation: await owner.baseRepository_.serialize(invitation) };
  }
  if (previous.status === "revoked") conflict("Create a new invitation after revocation");
  // issueInvitation and retry both already hold the same Company FOR UPDATE
  // lock through their transaction. Check after that lock, not just the old
  // invitation lock: an expired link may have been replaced by a newer one.
  const other = await one(owner, "b2bCompanyInvitationService", {
    company_id: previous.company_id, email: normalizeInvitationEmail(previous.email),
    status: "pending", expires_at: { $gt: new Date() }, id: { $ne: id },
  }, context);
  if (other) conflict("A pending invitation already exists; retry or revoke it");
  const secret = invitationToken(), issuedAt = new Date();
  const legacyHours = (new Date(previous.expires_at).getTime() - new Date(previous.token_issued_at ?? previous.created_at).getTime()) / 3600000;
  const storedHours = Number(previous.expires_in_hours ?? Math.round(legacyHours));
  const hours = Number.isInteger(storedHours) && storedHours >= 1 && storedHours <= 168 ? storedHours : 72;
  const [invitation] = await service(owner, "b2bCompanyInvitationService").update([{
    id, token_hash: secret.hash, token_issued_at: issuedAt,
    expires_at: new Date(issuedAt.getTime() + hours * 3600000), expires_in_hours: hours,
    last_issued_by: acting.id, last_issued_by_type: acting.type,
    status: "pending", delivery_status: "not_sent", delivery_error: null,
  }], context);
  return { invitation: await owner.baseRepository_.serialize(invitation), token: secret.token };
}

export type InvitationDelivery = { delivery_status: string; delivery_error: string | null };
/** Provider work happens outside this transaction. A late provider response must
 * never update another token generation or lose a concurrent attempt count. */
export async function recordInvitationDelivery(owner: any, id: string, expectedTokenHash: string, delivery: InvitationDelivery, attempted: boolean, context: any) {
  const candidate = await context.transactionManager.execute("select company_id from b2b_company_invitation where id = ? and deleted_at is null", [id]);
  if (!candidate.length) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Invitation not found");
  await lock(owner, "b2b_company", candidate[0].company_id, context);
  await lock(owner, "b2b_company_invitation", id, context);
  const current = await one(owner, "b2bCompanyInvitationService", { id }, context);
  if (current.token_hash !== expectedTokenHash || current.status !== "pending" || !(new Date(current.expires_at).getTime() > Date.now()))
    return { invitation: await owner.baseRepository_.serialize(current), applied: false };
  const [invitation] = await service(owner, "b2bCompanyInvitationService").update([{
    id,
    delivery_status: delivery.delivery_status,
    delivery_error: delivery.delivery_error,
    delivery_attempts: Number(current.delivery_attempts || 0) + (attempted ? 1 : 0),
  }], context);
  return { invitation: await owner.baseRepository_.serialize(invitation), applied: true };
}
export async function acceptInvitation(owner: any, token: string, customer: { id: string; email: string }, context: any) {
  const candidate = await context.transactionManager.execute("select id, company_id from b2b_company_invitation where token_hash = ? and deleted_at is null", [tokenHash(token)]);
  if (!candidate.length) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Invitation not found");
  const company = await activeCompany(owner, candidate[0].company_id, context);
  await lock(owner, "b2b_company_invitation", candidate[0].id, context);
  const invitation = await one(owner, "b2bCompanyInvitationService", { id: candidate[0].id }, context);
  assertInvitationAcceptance(invitation, token, customer.email);
  const [previousBuyer] = await service(owner, "b2bBuyerService").list({ company_id: company.id, customer_id: customer.id }, { take: 1 }, context);
  if (previousBuyer?.revoked_at && new Date(invitation.token_issued_at ?? invitation.created_at).getTime() <= new Date(previousBuyer.revoked_at).getTime())
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This invitation predates access revocation; ask the merchant for a new invitation");
  const buyer = await owner.grantBuyer(company.id, customer.id, { ...context, buyer_role: companyRole(invitation.role ?? "member"), actor: { type: "customer", id: customer.id }, origin: "store" });
  await service(owner, "b2bCompanyInvitationService").update([{ id: invitation.id, status: "accepted", accepted_customer_id: customer.id, accepted_at: new Date() }], context);
  return { company: await owner.baseRepository_.serialize(company), buyer };
}
