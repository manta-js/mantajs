import { createHash } from "node:crypto";
import { ContainerRegistrationKeys, MedusaError, MedusaContextType, Modules } from "@medusajs/framework/utils";
import { createStep, createWorkflow, StepResponse, transform, when, WorkflowResponse } from "@medusajs/framework/workflows-sdk";
import { acquireLockStep, releaseLockStep, createCustomerAccountWorkflow } from "@medusajs/medusa/core-flows";
import { claimIdentityEmail, normalizeInvitationEmail } from "../lib/admission-policy";

/** Private adapter input. The token is hashed before entering the workflow so
 * its reusable secret is never retained in workflow execution data. */
export type ClaimCompanyInvitationInput = { token_hash: string; auth_identity_id: string; auth_provider: string };
const unavailable = (message: string): never => { throw new MedusaError(MedusaError.Types.CONFLICT, message); };
async function invitationForIdentity(container: any, input: ClaimCompanyInvitationInput) {
  const identity = await container.resolve(Modules.AUTH).retrieveAuthIdentity(input.auth_identity_id, { relations: ["provider_identities"] });
  const email = claimIdentityEmail(identity, input.auth_provider);
  const svc = container.resolve("b2b_core");
  const [invitation] = await svc.listCompanyInvitations({ token_hash: input.token_hash }, { take: 1 });
  if (!invitation) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Invitation not found");
  if (invitation.status !== "pending" || new Date(invitation.expires_at).getTime() <= Date.now())
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Invitation expired, revoked or already accepted");
  if (normalizeInvitationEmail(invitation.email) !== email) throw new MedusaError(MedusaError.Types.FORBIDDEN, "Authenticate with the invited email address");
  const company = await svc.retrieveCompany(invitation.company_id);
  if (company.status !== "active") throw new MedusaError(MedusaError.Types.FORBIDDEN, "Company is suspended");
  return { email, invitation };
}
const b2bPrepareClaimIdentity = createStep("b2b-prepare-claim-identity", async (input: ClaimCompanyInvitationInput, { container }) => {
  const { email } = await invitationForIdentity(container, input);
  return new StepResponse({ email, lock: `b2b-invitation-claim-email:${createHash("sha256").update(email).digest("hex")}` });
});
const b2bPrepareInvitationClaim = createStep("b2b-prepare-invitation-claim", async (input: ClaimCompanyInvitationInput, { container }) => {
  // Re-read after the email lock: no second claim may select the same guest.
  const { email, invitation } = await invitationForIdentity(container, input);
  const customers = await container.resolve(Modules.CUSTOMER).listCustomers({ email: { $ilike: email.replace(/[\\%_]/g, "\\$&") } }, { take: 2 });
  if (customers.length > 1) unavailable("Several Customers have this email; ask the merchant to reconcile them before claiming access");
  const customer = customers[0] ?? null;
  if (customer?.has_account) unavailable("A Customer account already exists; sign in to that account instead");
  if (customer) {
    const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
    const bound = await db("auth_identity").whereNull("deleted_at").whereRaw("app_metadata->>'customer_id' = ?", [customer.id]).select("id");
    if (bound.length) unavailable("This Customer is already attached to an authentication identity; sign in to its existing account");
    const buyers = await container.resolve<any>("b2b_core").listBuyers({ company_id: invitation.company_id, customer_id: customer.id }, { take: 1 });
    if (buyers[0]?.revoked_at && new Date(invitation.token_issued_at ?? invitation.created_at).getTime() <= new Date(buyers[0].revoked_at).getTime())
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This invitation predates access revocation; ask the merchant for a new invitation");
  }
  return new StepResponse({ email, customer });
});
/** Row ownership is checked under the native Auth repository's transaction.
 * Native metadata writers use the same row lock when they update this identity.
 * This adapter is qualified against Medusa 2.23.1's internal repository API. */
async function writeOwnedBinding(container: any, authId: string, customerId: string, remove: boolean) {
  const auth = container.resolve(Modules.AUTH);
  return auth.baseRepository_.transaction(async (manager: any) => {
    const [row] = await manager.execute("select id, app_metadata from auth_identity where id = ? and deleted_at is null for update", [authId]);
    if (!row) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Authentication identity unavailable");
    const metadata = { ...(row.app_metadata ?? {}) };
    if (remove) {
      if (metadata.customer_id !== customerId) return false;
      delete metadata.customer_id;
    } else {
      if (metadata.customer_id) unavailable("This identity was attached to another Customer during claim; sign in again");
      metadata.customer_id = customerId;
    }
    // LocalWorkflow's module proxy preserves only explicitly tagged contexts.
    const sharedContext = { __type: MedusaContextType, transactionManager: manager };
    if (remove) {
      // Native DAL merges JSON objects. Replace the managed map first so its
      // subsequent public update cannot resurrect the key removed under CAS.
      const entity = await auth.authIdentityService_.retrieve(authId, {}, sharedContext);
      entity.app_metadata = metadata;
    }
    await auth.updateAuthIdentities({ id: authId, app_metadata: metadata }, sharedContext);
    return true;
  });
}
const b2bBindClaimedIdentity = createStep("b2b-bind-claimed-identity", async (input: { auth_id: string; customer_id: string }, { container }) => {
  await writeOwnedBinding(container, input.auth_id, input.customer_id, false);
  return new StepResponse({ bound: true }, input);
}, async (input: { auth_id: string; customer_id: string } | undefined, { container }) => {
  if (input) await writeOwnedBinding(container, input.auth_id, input.customer_id, true);
});
/** The native workflow keeps its account-creation validation hook and internal
 * rollback. Once it succeeds, only this ownership-aware parent compensates it;
 * native set-auth-app-metadata's blind compensation is not replayed by parent. */
const b2bCreateClaimedAccount = createStep("b2b-create-claimed-account", async (input: { auth_id: string; email: string }, { container }) => {
  const { result: customer } = await createCustomerAccountWorkflow(container).run({ input: { authIdentityId: input.auth_id, customerData: { email: input.email } } });
  return new StepResponse(customer, { auth_id: input.auth_id, customer_id: customer.id });
}, async (input: { auth_id: string; customer_id: string } | undefined, { container }) => {
  if (!input) return;
  await writeOwnedBinding(container, input.auth_id, input.customer_id, true);
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const bound = await db("auth_identity").whereNull("deleted_at").whereRaw("app_metadata->>'customer_id' = ?", [input.customer_id]).select("id");
  if (!bound.length) await container.resolve(Modules.CUSTOMER).deleteCustomers([input.customer_id]);
});
/** The native update-customers step's compensation omits has_account. Keep the
 * native Customer service operation, with explicit compensation for this flag. */
const b2bClaimGuestCustomer = createStep("b2b-claim-guest-customer", async (input: { customer_id: string }, { container }) => {
  const service = container.resolve<any>(Modules.CUSTOMER);
  const before = await service.retrieveCustomer(input.customer_id);
  if (before.has_account) unavailable("A Customer account already exists; sign in instead");
  // has_account is an internal native model field, intentionally absent from
  // the public profile update DTO; no request field is forwarded here.
  const updated = await service.updateCustomers(input.customer_id, { has_account: true });
  const customer = Array.isArray(updated) ? updated[0] : updated;
  return new StepResponse(customer, { customer_id: input.customer_id });
}, async (input: { customer_id: string } | undefined, { container }) => {
  if (!input) return;
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  const bound = await db("auth_identity").whereNull("deleted_at").whereRaw("app_metadata->>'customer_id' = ?", [input.customer_id]).select("id");
  // Metadata compensation runs before this step; never erase another binding.
  if (!bound.length) await container.resolve<any>(Modules.CUSTOMER).updateCustomers(input.customer_id, { has_account: false });
});
const b2bFinishInvitationClaim = createStep("b2b-finish-invitation-claim", async (input: { command: ClaimCompanyInvitationInput; customer_id: string }, { container }) => {
  const svc = container.resolve<any>("b2b_core");
  const [invitation] = await svc.listCompanyInvitations({ token_hash: input.command.token_hash }, { take: 1 });
  if (!invitation || invitation.status !== "pending" || new Date(invitation.expires_at).getTime() <= Date.now()) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Invitation is no longer available");
  const company = await svc.retrieveCompany(invitation.company_id);
  if (company.status !== "active") throw new MedusaError(MedusaError.Types.FORBIDDEN, "Company is suspended");
  const identity = await container.resolve(Modules.AUTH).retrieveAuthIdentity(input.command.auth_identity_id, { relations: ["provider_identities"] });
  if (identity.app_metadata?.customer_id !== input.customer_id) unavailable("The authentication identity was changed during claim");
  const customer = await container.resolve(Modules.CUSTOMER).retrieveCustomer(input.customer_id);
  if (!customer.has_account || normalizeInvitationEmail(customer.email) !== normalizeInvitationEmail(invitation.email)) unavailable("The Customer changed during claim");
  if (claimIdentityEmail({ ...identity, app_metadata: {} }, input.command.auth_provider) !== normalizeInvitationEmail(invitation.email)) unavailable("The identity email changed during claim");
  const sameEmail = await container.resolve(Modules.CUSTOMER).listCustomers({ email: { $ilike: normalizeInvitationEmail(customer.email).replace(/[\\%_]/g, "\\$&") } }, { take: 2 });
  if (sameEmail.length !== 1 || sameEmail[0].id !== customer.id) unavailable("Customer records changed during claim; ask the merchant to reconcile them");
  const buyers = await svc.listBuyers({ company_id: invitation.company_id, customer_id: customer.id }, { take: 1 });
  if (buyers[0]?.revoked_at && new Date(invitation.token_issued_at ?? invitation.created_at).getTime() <= new Date(buyers[0].revoked_at).getTime()) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Access was revoked during claim");
  return new StepResponse({ customer: { id: customer.id, email: customer.email }, claimed: true });
});
/** Claims native identity only. Buyer activation and token consumption remain a
 * separate explicit acceptance after native login issues a bound Customer JWT. */
// eslint-disable-next-line @medusajs/workflow-id-matches-export-or-filename -- Stable B2B command ID follows the Company workflow family.
export const claimCompanyInvitationWorkflow = createWorkflow("b2b-claim-company-invitation", (input: ClaimCompanyInvitationInput) => {
  const authLock = transform(input, input => `b2b-invitation-claim-auth:${input.auth_identity_id}`);
  acquireLockStep({ key: authLock, timeout: 10, ttl: 120, executeOnSubWorkflow: true });
  const identity = b2bPrepareClaimIdentity(input);
  acquireLockStep({ key: identity.lock, timeout: 10, ttl: 120, executeOnSubWorkflow: true }).config({ name: "b2b-lock-claim-email" });
  const prepared = b2bPrepareInvitationClaim(transform({ input, identity }, ({ input }) => input));
  const existing = when("b2b-claim-existing-customer", { prepared }, ({ prepared }) => !!prepared.customer).then(() => {
    const customer = b2bClaimGuestCustomer({ customer_id: prepared.customer!.id });
    const metadata = b2bBindClaimedIdentity({ auth_id: input.auth_identity_id, customer_id: customer.id });
    return transform({ customer, metadata }, ({ customer }) => customer);
  });
  const created = when("b2b-claim-new-customer", { prepared }, ({ prepared }) => !prepared.customer).then(() => b2bCreateClaimedAccount({ auth_id: input.auth_identity_id, email: prepared.email }));
  const finished = b2bFinishInvitationClaim(transform({ input, existing, created }, ({ input, existing, created }) => ({ command: input, customer_id: (existing ?? created)!.id })));
  releaseLockStep({ key: transform({ finished, authLock, identity }, ({ authLock, identity }) => [identity.lock, authLock]) });
  return new WorkflowResponse(finished);
});
