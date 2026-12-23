import { canFinalizeSession } from "./native-payment";
import { assertPrivateDraftConversion } from "./private-draft-conversion";
import { verifyMerchantPlacement, type MerchantPlacement } from "./merchant-placement";
import { AsyncLocalStorage } from "node:async_hooks";
import type { MedusaContainer } from "@medusajs/framework/types";
import { MathBN, MedusaError, Modules } from "@medusajs/framework/utils";
import { installCompanyPaymentGuard } from "@mantajs/core/lib/company-payment-guard";
import { service, query } from "./context";
import { assertPropositionLease, withPropositionLease } from "./lease";
import { advanceDraftAttempt, hasRequiredDraftApprovalReceipts, draftPlacementExtensions, draftPlacementInput, liveDraftAttempt, reconcileDraftAttempt, storedDraftAttempt, verifyDraftAttempt } from "./draft-placement";

const invocation = new AsyncLocalStorage<{ attempt_id: string; mode: "payment" | "conversion" | "rollback" }>();
const marker = Symbol.for("@mantajs/core/negotiated-draft-guard/v1");
const contextKey = "manta_draft_placement_attempt_id";
const merchantInvocation = new AsyncLocalStorage<{ intent: MerchantPlacement; mode: "conversion" | "rollback" }>();
export const withMerchantDraftPlacementInvocation = <T>(intent: MerchantPlacement, mode: "conversion" | "rollback", job: () => Promise<T>) => merchantInvocation.run({ intent, mode }, job);
let resumePlacement: ((scope: MedusaContainer, input: any) => Promise<unknown>) | undefined;
export function registerDraftPlacementResumer(resume: (scope: MedusaContainer, input: any) => Promise<unknown>) { resumePlacement = resume; }
async function resumeAfterNativePayment(scope: MedusaContainer, sessionId: string) {
 if (!resumePlacement) return;
 const { data: sessions } = await query(scope).graph({ entity: "payment_session", fields: ["id", "payment_collection_id"], filters: { id: sessionId } });
 if (!sessions[0]) return;
 const { data: bindings } = await query(scope).graph({ entity: "order_payment_collection", fields: ["order_id"], filters: { payment_collection_id: sessions[0].payment_collection_id } });
 if (!bindings[0]?.order_id) return;
 const [p] = await service(scope).listPropositions({ draft_order_id: bindings[0].order_id }, { take: 1 }); if (!p || p.status !== "published") return;
 await withPropositionLease(scope, p.id, async () => {
  const attempt = await liveDraftAttempt(scope, p.draft_order_id); if (!attempt?.confirmation_input?.signature || !attempt.payment_sessions.some((item: any) => item.session_id === sessionId)) return;
  const checked = await verifyDraftAttempt(scope, attempt);
  if (checked.order.is_draft_order === true) {
   if (attempt.state !== "session_bound" || !attempt.payment_sessions.length || attempt.payment_sessions.some((item: any) => !item.session_id)) return;
   for (const claim of attempt.payment_sessions) { const session = await scope.resolve<any>(Modules.PAYMENT).retrievePaymentSession(claim.session_id); if (!canFinalizeSession(session)) return; }
  } else if (!["converting", "converted", "committed", "reconciliation_required"].includes(attempt.state)) return;
  await resumePlacement!(scope, { ...attempt.confirmation_input, draft_placement_attempt_id: attempt.id });
 });
}

const object = (value: any): Record<string, any> => value && typeof value === "object" ? value : {};
const refuse = (message: string): never => { throw new MedusaError(MedusaError.Types.NOT_ALLOWED, message, "negotiated_draft_placement_required"); };
/** Private process context, reconstructed only from a persisted server attempt by the gateway. */
export const withDraftPlacementInvocation = <T>(attemptId: string, mode: "payment" | "conversion" | "rollback", job: () => Promise<T>) => invocation.run({ attempt_id: attemptId, mode }, job);
const serial = new Map<string, Promise<unknown>>();
async function serialize<T>(key: string, job: () => Promise<T>): Promise<T> {
 const before = serial.get(key) ?? Promise.resolve(); const next = before.catch(() => undefined).then(job); serial.set(key, next);
 try { return await next; } finally { if (serial.get(key) === next) serial.delete(key); }
}
async function boundDraft(scope: MedusaContainer, orderId: string) {
 const [p] = await service(scope).listPropositions({ draft_order_id: orderId }, { take: 1 });
 const { data } = await query(scope).graph({ entity: "order", fields: ["id", "is_draft_order"], filters: { id: orderId } });
 if (!p) { if (data[0]?.is_draft_order === true) await assertPrivateDraftConversion(scope, orderId); return undefined; }
 if (!data[0]) refuse("Negotiated native resource disappeared");
 return data[0].is_draft_order === true ? p : undefined;
}
async function checkedInvocation(scope: MedusaContainer, p: any, mode: "payment" | "conversion" | "rollback"): Promise<any> {
 const merchant = merchantInvocation.getStore();
 if (merchant && mode !== "payment" && (merchant.mode === mode || merchant.mode === "conversion" && mode === "rollback")) { await verifyMerchantPlacement(scope, p, merchant.intent, { converted: mode === "rollback", rollback: mode === "rollback" }); return undefined; }
 const token = invocation.getStore(); if (!token || (token.mode !== mode && !(mode === "rollback" && token.mode === "conversion"))) refuse("Use the negotiated Draft placement gateway before stock or payment");
 await assertPropositionLease(p.id); const attempt = await storedDraftAttempt(scope, token!.attempt_id);
 if (attempt.proposition_id !== p.id || attempt.draft_order_id !== p.draft_order_id || ["canceled", "committed", "reconciliation_required"].includes(attempt.state)) refuse("No current durable Draft placement attempt");
 if (mode === "rollback" && attempt.payment_sessions?.length) refuse("Do not roll back a potentially fundable converted Draft; reconcile the original placement");
 await verifyDraftAttempt(scope, attempt);
 if (!hasRequiredDraftApprovalReceipts(attempt)) refuse("Draft placement needs its initial approval receipts");
 if (mode !== "rollback") for (const provider of draftPlacementExtensions(scope)) await provider.validateDraftPlacement(draftPlacementInput(attempt), { container: scope });
 return attempt;
}
async function collectionDraft(scope: MedusaContainer, collectionId: string) {
 const { data } = await query(scope).graph({ entity: "order_payment_collection", fields: ["order_id"], filters: { payment_collection_id: collectionId } });
 if (!data[0]?.order_id) return undefined;
 return boundDraft(scope, data[0].order_id);
}
async function checkedSession(scope: MedusaContainer, id: string) {
 const { data } = await query(scope).graph({ entity: "payment_session", fields: ["id", "payment_collection_id", "provider_id", "context", "amount", "raw_amount", "currency_code"], filters: { id } });
 const session = data[0]; if (!session) return undefined;
 const p = await collectionDraft(scope, session.payment_collection_id); if (!p) return undefined;
 return withPropositionLease(scope, p.id, async () => {
  let attempt = await liveDraftAttempt(scope, p.draft_order_id); if (!attempt) refuse("Draft session has no durable placement authorization");
  await verifyDraftAttempt(scope, attempt);
  const claim = (attempt.payment_sessions ?? []).find((item: any) => item.payment_collection_id === session.payment_collection_id && item.provider_id === session.provider_id);
  if (!claim || (claim.session_id && claim.session_id !== id) || (!claim.session_id && object(session.context)[contextKey] !== attempt.id) || !MathBN.eq(claim.amount, session.raw_amount ?? session.amount) || claim.currency_code !== session.currency_code) return reconcileDraftAttempt(scope, attempt, "Native Draft session does not match the initial server claim");
  if (!claim.session_id) attempt = await serialize(attempt.id, async () => {
   const fresh = await storedDraftAttempt(scope, attempt.id);
   return advanceDraftAttempt(scope, fresh, { payment_sessions: fresh.payment_sessions.map((item: any) => item.key === claim.key ? { ...item, session_id: id } : item) });
  });
  if (!hasRequiredDraftApprovalReceipts(attempt)) refuse("Draft session has no initial approval receipt");
  for (const provider of draftPlacementExtensions(scope)) await provider.validateDraftPlacement(draftPlacementInput(attempt), { container: scope });
  return attempt;
 });
}
async function withCheckedSession<T>(scope: MedusaContainer, id: string, job: (attempt: any | undefined) => Promise<T>): Promise<T> {
 const { data } = await query(scope).graph({ entity: "payment_session", fields: ["id", "payment_collection_id"], filters: { id } });
 const p = data[0] ? await collectionDraft(scope, data[0].payment_collection_id) : undefined;
 if (!p) return job(undefined);
 return withPropositionLease(scope, p.id, async () => job(await checkedSession(scope, id)));
}
function wrap(target: any, name: string, factory: (original: (...args: any[]) => any) => (...args: any[]) => any) {
 const original = target[name]; if (typeof original !== "function" || original[marker]) return;
 const guarded = factory(original);
 for (const key of Object.getOwnPropertySymbols(original)) Object.defineProperty(guarded, key, Object.getOwnPropertyDescriptor(original, key)!);
 Object.defineProperty(guarded, marker, { value: true }); target[name] = guarded;
}
/** Cart installs first. Both method markers survive shallow scoped module views. */
export function installDraftPaymentGuard(scope: MedusaContainer) {
 installCompanyPaymentGuard(scope);
 if (!scope.hasRegistration("b2b_proposition_management")) return;
 if (scope.hasRegistration(Modules.INVENTORY)) {
  const inventory = scope.resolve<any>(Modules.INVENTORY);
  wrap(inventory, "createReservationItems", original => async function(this: any, ...args: any[]) {
   const rows = Array.isArray(args[0]) ? args[0] : [args[0]]; const ids = rows.map((row: any) => row?.line_item_id).filter(Boolean);
   if (ids.length) {
    const items = await scope.resolve<any>(Modules.ORDER).listOrderItems({ item_id: ids }, { take: null, select: ["item_id", "order_id"] });
    for (const id of new Set(items.map((item: any) => item.order_id))) { const p = await boundDraft(scope, id as string); if (p) await checkedInvocation(scope, p, "conversion"); }
   }
   return original.apply(this, args);
  });
  wrap(inventory, "deleteReservationItems", original => async function(this: any, ...args: any[]) {
   const token = invocation.getStore(); if (!token || !["conversion", "rollback"].includes(token.mode)) return original.apply(this, args);
   const ids = Array.isArray(args[0]) ? args[0] : [args[0]];
   const reservations = await inventory.listReservationItems({ id: ids }, { take: null, select: ["id", "line_item_id"] });
   const items = reservations.length ? await scope.resolve<any>(Modules.ORDER).listOrderItems({ item_id: reservations.map((row: any) => row.line_item_id).filter(Boolean) }, { take: null, select: ["order_id"] }) : [];
   for (const id of new Set(items.map((item: any) => item.order_id))) {
    const [p] = await service(scope).listPropositions({ draft_order_id: id }, { take: 1 }); if (!p) continue;
    const attempt = await liveDraftAttempt(scope, id as string);
    if (attempt && attempt.id === token.attempt_id && (attempt.state === "committed" || attempt.payment_sessions?.length)) refuse("Keep stock belonging to a fundable or committed negotiated Order");
   }
   return original.apply(this, args);
  });
 }
 if (scope.hasRegistration(Modules.ORDER)) {
  const orders = scope.resolve<any>(Modules.ORDER);
  wrap(orders, "updateOrders", original => async function(this: any, ...args: any[]) {
   const rows = args[1]?.is_draft_order !== undefined ? [{ selector: typeof args[0] === "string" ? { id: args[0] } : args[0], data: args[1] }] : Array.isArray(args[0]) ? args[0] : [args[0]];
   for (const row of rows) {
    const data = object(row.data ?? row); if (data.is_draft_order === undefined) continue;
    const selector = row.selector ?? { id: row.id }; const actual = await orders.listOrders(selector, { take: null, select: ["id", "is_draft_order"] });
    for (const native of actual) {
     const [p] = await service(scope).listPropositions({ draft_order_id: native.id }, { take: 1 }); if (!p) { if (data.is_draft_order === false && native.is_draft_order === true) await assertPrivateDraftConversion(scope, native.id); continue; }
     if (data.is_draft_order === false && native.is_draft_order === true) await checkedInvocation(scope, p, "conversion");
     if (data.is_draft_order === true && native.is_draft_order === false) await checkedInvocation(scope, p, "rollback");
    }
   }
   return original.apply(this, args);
  });
 }
 if (!scope.hasRegistration(Modules.PAYMENT)) return;
 const payment = scope.resolve<any>(Modules.PAYMENT);
 wrap(payment, "createPaymentSession", original => async function(this: any, ...args: any[]) {
  const p = typeof args[0] === "string" ? await collectionDraft(scope, args[0]) : undefined; if (!p) return original.apply(this, args);
  let attempt = await checkedInvocation(scope, p, "payment"); const input = object(args[1]);
  const { data } = await query(scope).graph({ entity: "payment_collection", fields: ["id", "amount", "raw_amount", "currency_code"], filters: { id: args[0] } }); const collection = data[0];
  const verified = await verifyDraftAttempt(scope, attempt);
  const { data: regions } = await query(scope).graph({ entity: "region", fields: ["id", "payment_providers.id"], filters: { id: verified.order.region_id } });
  const active = await payment.listPaymentProviders({ id: input.provider_id, is_enabled: true });
  if (!collection || !MathBN.eq(collection.raw_amount ?? collection.amount, input.amount) || collection.currency_code !== input.currency_code || !active.length || !regions[0]?.payment_providers?.some((provider: any) => provider.id === input.provider_id)) refuse("Draft collection amount, currency or active regional provider is invalid");
  const key = `${args[0]}:${input.provider_id}`;
  attempt = await serialize(attempt.id, async () => {
   const fresh = await storedDraftAttempt(scope, attempt.id);
   if (fresh.payment_sessions.some((item: any) => item.key === key)) refuse("Provider already claimed; resume the original Draft session");
   return advanceDraftAttempt(scope, fresh, { state: "provider_pending", payment_sessions: [...fresh.payment_sessions, { key, payment_collection_id: args[0], provider_id: input.provider_id, amount: MathBN.convert(collection.raw_amount ?? collection.amount).toFixed(), currency_code: collection.currency_code, session_id: null }] });
  });
  args[1] = { ...input, context: { ...object(input.context), [contextKey]: attempt.id, idempotency_key: `${attempt.idempotency_key}:${key}` } };
  try {
   const session = await original.apply(this, args); if (!session?.id) return reconcileDraftAttempt(scope, await storedDraftAttempt(scope, attempt.id), "Native provider returned no session");
   await serialize(attempt.id, async () => { const fresh = await storedDraftAttempt(scope, attempt.id); const claim = fresh.payment_sessions.find((item: any) => item.key === key); if (claim.session_id && claim.session_id !== session.id) return reconcileDraftAttempt(scope, fresh, "Native Draft session binding raced another result"); return advanceDraftAttempt(scope, fresh, { payment_sessions: fresh.payment_sessions.map((item: any) => item.key === key ? { ...item, session_id: session.id } : item) }); });
   return session;
  } catch (error) { const fresh = await storedDraftAttempt(scope, attempt.id); await advanceDraftAttempt(scope, fresh, { state: "reconciliation_required" }); throw error; }
 });
 wrap(payment, "authorizePaymentSession", original => async function(this: any, ...args: any[]) { return withCheckedSession(scope, args[0], async attempt => { if (attempt) args[1] = { ...object(args[1]), idempotency_key: `${attempt.idempotency_key}:authorize:${args[0]}` }; const result = await original.apply(this, args); await resumeAfterNativePayment(scope, args[0]); return result; }); });
 wrap(payment, "capturePayment", original => async function(this: any, ...args: any[]) { if (!args[0]?.payment_id) return original.apply(this, args); const { data } = await query(scope).graph({ entity: "payment", fields: ["payment_session_id"], filters: { id: args[0].payment_id } }); return data[0]?.payment_session_id ? withCheckedSession(scope, data[0].payment_session_id, async () => { const result = await original.apply(this, args); await resumeAfterNativePayment(scope, data[0].payment_session_id); return result; }) : original.apply(this, args); });
 wrap(payment, "updatePaymentSession", original => async function(this: any, ...args: any[]) { const attempt = await checkedSession(scope, args[0]?.id); if (attempt && (args[0]?.amount !== undefined || args[0]?.currency_code !== undefined)) refuse("Do not reprice a fundable negotiated Draft session"); return original.apply(this, args); });
 wrap(payment, "deletePaymentSession", original => async function(this: any, ...args: any[]) { if (await checkedSession(scope, args[0])) refuse("Do not delete a potentially fundable Draft session; reconcile its provider"); return original.apply(this, args); });
}
