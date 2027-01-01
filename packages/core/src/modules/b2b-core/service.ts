import { newCompanyBilling, type CompanyDetailsInput } from "../../lib/company-details";
import { companyRole, assertCompanyCapability, assertNotLastAdministrator } from "../../lib/company-roles";
import { admissionSettingsWrite } from "../../lib/invitation-configuration";
import { type AdmissionSettings } from "../../lib/admission-policy";
import * as admission from "./admission";
import { SALES_PORTFOLIO_LOCK, type SalesCoreAdapter } from "../../sales-scope";
import { randomUUID } from "node:crypto";
import type { Context } from "@medusajs/framework/types";
import {
  MedusaService,
  defineJoinerConfig,
  InjectTransactionManager,
  InjectManager,
  EmitEvents,
  MedusaContext,
  MedusaError,
} from "@medusajs/framework/utils";
import {
  AdmissionRequest,
  CompanyInvitation,
  AdmissionSetting,
  Company,
  CompanyAddress,
  Buyer,
  CartContext,
  CartActivity,
  CheckoutAttempt,
  CartHold,
  OrderContext,
  CompanyGroup,
  CompanyGroupMembership,
  CommerceSetting,
  OrderPlacement,
  CartDraftPreparation,
  CampaignContext,
} from "./models";
import { B2BExtensionRegistry } from "../../extensions/registry";
import {
  B2BEvents,
  B2B_EVENT_SCHEMA_VERSION,
  B2B_UNKNOWN_SYSTEM_ACTOR,
  type B2BAudit,
  type B2BEventName,
} from "../../extensions/events";
import type {
  B2BActorType,
  B2BCoreOptions,
  B2BOrigin,
} from "../../extensions/types";

/** Native Medusa Context, optionally carrying business-event provenance.
 * The provenance travels in the historical @MedusaContext argument so the
 * positional signatures stay unchanged; the native keys (transactionManager,
 * manager, messageAggregator, eventGroupId...) keep their usual meaning. */
export type B2BAuditedContext = Context & B2BAudit & { buyer_role?: "admin" | "member" };

const ACTOR_TYPES: readonly B2BActorType[] = ["customer", "user", "system"];
const ORIGINS: readonly B2BOrigin[] = [
  "store",
  "admin",
  "import",
  "system",
  "legacy",
];

/** Reads provenance from the context; malformed values fall back to unknown system. */
function auditOf(context: B2BAuditedContext | undefined): B2BAudit | undefined {
  const actor = context?.actor as any;
  const origin = context?.origin;
  const validActor =
    actor &&
    typeof actor === "object" &&
    ACTOR_TYPES.includes(actor.type) &&
    (actor.id === null || (typeof actor.id === "string" && actor.id !== ""))
      ? actor.id === null
        ? { type: actor.type, id: null, unknown: true as const }
        : { type: actor.type, id: actor.id }
      : undefined;
  const validOrigin = ORIGINS.includes(origin as B2BOrigin)
    ? origin
    : undefined;
  if (!validActor && !validOrigin) return undefined;
  return { actor: validActor, origin: validOrigin };
}

type ResourceType =
  "company" | "buyer" | "company_group_membership" | "company_address";

/** Queues a versioned business event on the same aggregator as CRUD events.
 *
 * Implemented guarantee (native @EmitEvents/@InjectTransactionManager order):
 * - when the public method opens its own transaction (no `transactionManager`
 *   in the context), the events are delivered after that transaction commits
 *   and a rollback discards them;
 * - self-registration writes Company, billing and Buyer through undecorated
 *   helpers inside one transaction, so its events follow that single commit.
 *
 * NOT guaranteed: when the caller supplies its own `transactionManager`, the
 * native decorator delivers the events when the method returns, i.e. before
 * the caller commits; a later caller rollback does not retract them. Callers
 * managing their own transaction must treat these events as hints and re-read
 * state. There is no outbox and no exactly-once delivery: dedupe on event_id. */
function recordBusinessEvent(
  context: Context,
  eventName: B2BEventName,
  companyId: string,
  resource: { type: ResourceType; id: string },
  action: string,
  audit: B2BAudit | undefined,
  extra: Record<string, unknown> = {},
) {
  const actor = audit?.actor
    ? { ...audit.actor }
    : { ...B2B_UNKNOWN_SYSTEM_ACTOR };
  context.messageAggregator?.saveRawMessageData(
    {
      eventName,
      source: "b2b_core",
      object: resource.type,
      action,
      context,
      data: {
        event_id: randomUUID(),
        schema_version: B2B_EVENT_SCHEMA_VERSION,
        occurred_at: new Date().toISOString(),
        company_id: companyId,
        resource: { ...resource },
        actor,
        origin: audit?.origin ?? "system",
        action,
        ...extra,
      },
    },
    { sharedContext: context } as any,
  );
}

function recordAddressEvent(
  context: Context,
  companyId: string,
  address: { id: string; kind?: string },
  action: "created" | "updated" | "deleted",
  audit: B2BAudit | undefined,
) {
  const name = {
    created: B2BEvents.COMPANY_ADDRESS_CREATED,
    updated: B2BEvents.COMPANY_ADDRESS_UPDATED,
    deleted: B2BEvents.COMPANY_ADDRESS_DELETED,
  }[action];
  recordBusinessEvent(
    context,
    name,
    companyId,
    { type: "company_address", id: address.id },
    action,
    audit,
    { kind: address.kind ?? null },
  );
}

import {
  CART_HOLD_RELEASED,
  assertPurchaseOpen,
  cartPurchaseState,
  toCartHoldDTO,
  type CartHoldDTO,
  type CartHoldHolder,
  type CartHoldTransitionInput,
  type CartPurchaseStateDTO,
  type HoldCartInput,
  type HoldCartResult,
} from "./cart-hold";

const sameHolder = (hold: CartHoldHolder, holder: CartHoldHolder) =>
  hold.holder_module === holder.holder_module &&
  hold.holder_ref === holder.holder_ref;

function requireHoldText(data: Record<string, unknown>, fields: string[]) {
  for (const field of fields)
    if (typeof data[field] !== "string" || !(data[field] as string).trim())
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `${field} is required`,
      );
}

// Query resolves generated methods using the DML names, including the B2b prefix.
const coreModels = {
  B2bAdmissionRequest: AdmissionRequest,
  B2bCompanyInvitation: CompanyInvitation,
  B2bAdmissionSetting: AdmissionSetting,
  B2bCompany: Company,
  B2bCompanyAddress: CompanyAddress,
  B2bBuyer: Buyer,
  B2bCartContext: CartContext,
  B2bCartActivity: CartActivity,
  B2bCheckoutAttempt: CheckoutAttempt,
  B2bCartHold: CartHold,
  B2bOrderContext: OrderContext,
  B2bCompanyGroup: CompanyGroup,
  B2bCompanyGroupMembership: CompanyGroupMembership,
  B2bCommerceSetting: CommerceSetting,
  B2bOrderPlacement: OrderPlacement,
  B2bCartDraftPreparation: CartDraftPreparation,
  B2bCampaignContext: CampaignContext,
}

// Keep the public beta 8 service methods pointing at the same decorated functions.
type LegacyMethods<T> = {
  [K in keyof T as K extends `${infer Action}B2b${infer Model}` ? `${Action}${Model}` : never]: T[K]
}
type NativeMethods = InstanceType<ReturnType<typeof MedusaService<{ __empty: never }, typeof coreModels>>>
interface B2BCoreService extends LegacyMethods<NativeMethods> {}
class B2BCoreService extends MedusaService(coreModels) {
  static {
    const native = Object.getPrototypeOf(this.prototype)
    for (const name of Object.getOwnPropertyNames(native)) {
      if (!/^(retrieve|list|listAndCount|create|update|delete|softDelete|restore)B2b[A-Z]/.test(name)) continue
      Object.defineProperty(this.prototype, name.replace("B2b", ""),
        Object.getOwnPropertyDescriptor(native, name)!)
    }
  }

  // MedusaService exposes these at runtime; its factory type omits protected members.
  declare protected __container__: Record<string, any>;
  declare protected baseRepository_: {
    serialize: (value: any) => Promise<any>;
  };

  /** A provider may be invoked once only. Ambiguous failures keep this claim. */
  @InjectManager()
  @InjectTransactionManager()
  async claimCheckoutAttemptForProvider(id: string, @MedusaContext() context: Context = {}): Promise<boolean> {
    const manager = context.transactionManager as { execute<T>(sql: string, parameters: unknown[]): Promise<T> };
    const claimed = await manager.execute<{ id: string }[]>(
      "update b2b_checkout_attempt set state = 'provider_pending', provider_attempted_at = now(), updated_at = now() where id = ? and state = 'prepared' and deleted_at is null returning id", [id],
    );
    return claimed.length === 1;
  }

  @InjectManager()
  @InjectTransactionManager()
  async claimCheckoutAttemptPreparation(id: string, previousToken: string, token: string, @MedusaContext() context: Context = {}): Promise<boolean> {
    const manager = context.transactionManager as { execute<T>(sql: string, parameters: unknown[]): Promise<T> };
    const rows=await manager.execute<{id:string}[]>("update b2b_checkout_attempt set preparation_token = ?, updated_at = now() where id = ? and preparation_token = ? and state = 'preparing' and deleted_at is null returning id",[token,id,previousToken]);
    return rows.length===1;
  }

  @InjectManager()
  @InjectTransactionManager()
  async completeCheckoutAttemptCancellation(id: string, token: string, @MedusaContext() context: Context = {}): Promise<boolean> {
    const manager = context.transactionManager as { execute<T>(sql: string, parameters: unknown[]): Promise<T> };
    const rows=await manager.execute<{id:string}[]>("update b2b_checkout_attempt set state = 'canceled', updated_at = now() where id = ? and preparation_token = ? and state = 'reconciliation_required' and provider_attempted_at is null and payment_session_id is null and order_id is null and deleted_at is null returning id",[id,token]);
    return rows.length===1;
  }

  @InjectManager()
  @InjectTransactionManager()
  async finishCheckoutAttemptPreparation(id: string, token: string, receipts: Record<string, unknown>, @MedusaContext() context: Context = {}): Promise<boolean> {
    const manager = context.transactionManager as { execute<T>(sql: string, parameters: unknown[]): Promise<T> };
    const rows=await manager.execute<{id:string}[]>("update b2b_checkout_attempt set state = 'prepared', receipts = ?::jsonb, updated_at = now() where id = ? and preparation_token = ? and state = 'preparing' and deleted_at is null returning id",[JSON.stringify(receipts),id,token]);
    return rows.length===1;
  }

  @InjectManager()
  @InjectTransactionManager()
  async cancelCheckoutAttemptPreparation(id: string, token: string, reason: string, receipts: Record<string, unknown>, @MedusaContext() context: Context = {}): Promise<boolean> {
    const manager = context.transactionManager as { execute<T>(sql: string, parameters: unknown[]): Promise<T> };
    const rows=await manager.execute<{id:string}[]>("update b2b_checkout_attempt set state = 'reconciliation_required', error = ?, receipts = ?::jsonb, updated_at = now() where id = ? and preparation_token = ? and state = 'preparing' and deleted_at is null returning id",[reason,JSON.stringify(receipts),id,token]);
    return rows.length===1;
  }

  @InjectManager()
  @InjectTransactionManager()
  async bindCheckoutAttemptOrder(id: string, orderId: string, @MedusaContext() context: Context = {}): Promise<boolean> {
    const manager = context.transactionManager as { execute<T>(sql: string, parameters: unknown[]): Promise<T> };
    const rows=await manager.execute<{id:string}[]>("update b2b_checkout_attempt set order_id = ?, state = 'completing', updated_at = now() where id = ? and (order_id is null or order_id = ?) and state in ('session_bound','completing','reconciliation_required') and deleted_at is null returning id",[orderId,id,orderId]);
    return rows.length===1;
  }

  @InjectManager()
  @InjectTransactionManager()
  async markCheckoutAttemptReconciliation(id: string, reason: string, @MedusaContext() context: Context = {}): Promise<void> {
    const manager = context.transactionManager as { execute<T>(sql: string, parameters: unknown[]): Promise<T> };
    await manager.execute("update b2b_checkout_attempt set state = 'reconciliation_required', error = ?, updated_at = now() where id = ? and state <> 'committed' and deleted_at is null",[reason,id]);
  }

  @InjectManager()
  @InjectTransactionManager()
  async bindCheckoutAttemptSession(id: string, sessionId: string, @MedusaContext() context: Context = {}): Promise<boolean> {
    const manager = context.transactionManager as { execute<T>(sql: string, parameters: unknown[]): Promise<T> };
    const bound=await manager.execute<{id:string}[]>(
      "update b2b_checkout_attempt set payment_session_id = ?, state = 'session_bound', updated_at = now() where id = ? and state in ('provider_pending', 'session_bound') and (payment_session_id is null or payment_session_id = ?) and deleted_at is null returning id",[sessionId,id,sessionId]);
    if(bound.length===1)return true;
    const completed=await manager.execute<{id:string}[]>("select id from b2b_checkout_attempt where id = ? and payment_session_id = ? and state = 'committed' and deleted_at is null",[id,sessionId]);
    return completed.length===1;
  }

  @InjectManager()
  @InjectTransactionManager()
  async markCheckoutAttemptAmbiguous(id: string, @MedusaContext() context: Context = {}): Promise<void> {
    const manager = context.transactionManager as { execute<T>(sql: string, parameters: unknown[]): Promise<T> };
    await manager.execute("update b2b_checkout_attempt set state = 'reconciliation_required', error = 'Provider creation outcome is ambiguous; authorization retained', updated_at = now() where id = ? and state <> 'committed' and deleted_at is null",[id]);
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async submitAdmissionRequest(payload: any, customerId: string, @MedusaContext() context: Context = {}) {
    return admission.submitAdmission(this, payload, customerId, context);
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async reviewAdmissionRequest(id: string, input: any, @MedusaContext() context: Context = {}) {
    return admission.reviewAdmission(this, id, input, context);
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async issueCompanyInvitation(companyId: string, email: string, actor: string, hours: number, @MedusaContext() context: B2BAuditedContext = {}) {
    return admission.issueInvitation(this, companyId, email, actor, hours, context);
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async changeCompanyInvitation(id: string, action: "retry" | "revoke", actorId: string, @MedusaContext() context: Context = {}) {
    if (typeof actorId !== "string" || !actorId) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Merchant actor required");
    return admission.changeInvitation(this, id, action, context, undefined, { id: actorId, type: "user" });
  }

  /** Store actor is explicit data, never a caller-supplied Medusa manager context. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async issueCompanyTeamInvitation(companyId: string, email: string, actorCustomerId: string, hours: number, @MedusaContext() context: B2BAuditedContext = {}) {
    if (typeof actorCustomerId !== "string" || !actorCustomerId)
      throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Customer authentication required");
    return admission.issueInvitation(this, companyId, email, actorCustomerId, hours, context, actorCustomerId);
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async changeCompanyTeamInvitation(companyId: string, id: string, action: "retry" | "revoke", actorCustomerId: string, @MedusaContext() context: Context = {}) {
    if (typeof actorCustomerId !== "string" || !actorCustomerId)
      throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Customer authentication required");
    return admission.changeInvitation(this, id, action, context, { company_id: companyId, customer_id: actorCustomerId });
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async recordInvitationDeliveryAtomic(id: string, expectedTokenHash: string, delivery: admission.InvitationDelivery, attempted: boolean, @MedusaContext() context: Context = {}) {
    return admission.recordInvitationDelivery(this, id, expectedTokenHash, delivery, attempted, context);
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async acceptCompanyInvitation(token: string, customer: { id: string; email: string }, @MedusaContext() context: Context = {}) {
    return admission.acceptInvitation(this, token, customer, context);
  }

  @InjectManager()
  @InjectTransactionManager()
  async saveAdmissionSettings(input: Partial<AdmissionSettings>, @MedusaContext() context: Context = {}) {
    await (context.transactionManager as any).execute("select pg_advisory_xact_lock(hashtextextended(?, 0))", ["b2b-admission-settings"]);
    const internal = this.__container__.b2bAdmissionSettingService;
    const [existing] = await internal.list({ id: "default" }, { take: 1 }, context);
    const validated = admissionSettingsWrite(existing, input);
    const [row] = existing ? await internal.update([{ id: "default", ...validated }], context) : await internal.create([{ id: "default", ...validated }], context);
    return this.baseRepository_.serialize(row);
  }

  /** Extensions of this module instance only (no global registry). */
  readonly extensions: B2BExtensionRegistry;
  readonly commerce: Readonly<{ mode: "b2b_only" | "mixed" }>;
  private salesPortfolioAdapter?: SalesCoreAdapter;
  registerSalesPortfolioAdapter(adapter: SalesCoreAdapter): Promise<void> {
    if (this.salesPortfolioAdapter)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "A sales portfolio adapter is already registered",
      );
    this.salesPortfolioAdapter = adapter;
    return Promise.resolve();
  }
  @InjectTransactionManager()
  private async lockSalesPortfolio(@MedusaContext() context: Context) {
    if (this.salesPortfolioAdapter)
      await (context.transactionManager as any).execute(
        "select pg_advisory_xact_lock(hashtextextended(?, 0))",
        [SALES_PORTFOLIO_LOCK],
      );
  }

  constructor(...args: any[]) {
    // Native module arguments: (container, moduleOptions, moduleDeclaration).
    super(...args);
    this.extensions = new B2BExtensionRegistry();
    const options = args[1] as B2BCoreOptions | undefined;
    if (!options?.commerce || !["b2b_only", "mixed"].includes(options.commerce.mode))
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Core commerce.mode must be b2b_only or mixed");
    this.commerce = Object.freeze({ mode: options.commerce.mode });
    for (const extension of options?.extensions ?? [])
      this.extensions.register(extension);
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async createCompanyWithBilling(
    data: any,
    @MedusaContext() context: B2BAuditedContext = {},
  ) {
    const audit = auditOf(context);
    return await this.createCompanyWithBilling_(data, audit, context);
  }

  /** No EmitEvents here: the public entry point owns publication. */
  @InjectTransactionManager()
  protected async createCompanyWithBilling_(
    data: any,
    audit: B2BAudit | undefined,
    @MedusaContext() context: Context,
  ) {
    const { billing_address, ...companyData } = data;
    const [company] = await this.__container__.b2bCompanyService.create(
      [companyData],
      context,
    );
    if (billing_address)
      await this.__container__.b2bCompanyAddressService.create(
        [
          {
            ...billing_address,
            company_id: company.id,
            kind: "billing",
            label: billing_address.label || "Billing",
            company: billing_address.company || company.name,
          },
        ],
        context,
      );
    if (this.salesPortfolioAdapter) {
      // Native create only persists into the UnitOfWork. The adapter uses raw SQL,
      // which must see Company and billing before commit in this same transaction.
      await (context.transactionManager as any).flush();
      await this.salesPortfolioAdapter.companyCreated(
        company.id,
        audit,
        context,
      );
    }
    const serialized = await this.baseRepository_.serialize(company);
    recordBusinessEvent(
      context,
      B2BEvents.COMPANY_CREATED,
      serialized.id,
      { type: "company", id: serialized.id },
      "created",
      audit,
      { to: { status: serialized.status } },
    );
    return serialized;
  }

  /** Trusted legacy backend entry point only; the public Store route now submits admission. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async registerCompanyForCustomer(
    data: any,
    @MedusaContext() context: Context = {},
  ) {
    const { customer_id, ...identity } = data;
    const audit: B2BAudit = {
      actor: { type: "customer", id: customer_id },
      origin: "store",
    };
    const company = await this.createCompanyWithBilling_(
      identity,
      audit,
      context,
    );
    const [buyer] = await this.__container__.b2bBuyerService.create(
      [{ company_id: company.id, customer_id, active: true, role: "admin" }],
      context,
    );
    recordBusinessEvent(
      context,
      B2BEvents.BUYER_GRANTED,
      company.id,
      { type: "buyer", id: buyer.id },
      "granted",
      audit,
      { customer_id, from: { active: null }, to: { active: true } },
    );
    return company;
  }

  /** Business update of a Company; status_changed only on a real transition. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async updateCompany(
    companyId: string,
    data: Record<string, any>,
    @MedusaContext() context: B2BAuditedContext = {},
  ) {
    const audit = auditOf(context);
    await (context.transactionManager as any).execute(
      "select id from b2b_company where id = ? and deleted_at is null for update",
      [companyId],
    );
    const [before] = await this.__container__.b2bCompanyService.list(
      { id: companyId },
      { take: 1 },
      context,
    );
    if (!before)
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Company not found");
    const previousStatus = before.status;
    const [company] = await this.__container__.b2bCompanyService.update(
      [{ selector: { id: companyId }, data }],
      context,
    );
    const serialized = await this.baseRepository_.serialize(company);
    if (data.status !== undefined && data.status !== previousStatus)
      recordBusinessEvent(
        context,
        B2BEvents.COMPANY_STATUS_CHANGED,
        companyId,
        { type: "company", id: companyId },
        "status_changed",
        audit,
        { from: { status: previousStatus }, to: { status: data.status } },
      );
    return serialized;
  }

  /** Resolve the current role under the same Company lock as demotions and revocations. */
  private async assertStoreCompanyManager_(
    company: { id: string; status: string },
    context: B2BAuditedContext,
  ) {
    const actor = context.actor;
    if (context.origin !== "store" || actor?.type !== "customer" || !actor.id || company.status !== "active")
      throw new MedusaError(MedusaError.Types.FORBIDDEN, "Company Admin access required");
    const [buyer] = await this.__container__.b2bBuyerService.list(
      { company_id: company.id, customer_id: actor.id, active: true },
      { take: 1 },
      context,
    );
    if (!buyer) throw new MedusaError(MedusaError.Types.FORBIDDEN, "Company Admin access required");
    assertCompanyCapability(buyer.role, "company.manage");
  }

  /** Identity and the single billing record share a transaction. No cart or order snapshots are rewritten. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async updateStoreCompanyDetails(
    companyId: string,
    data: CompanyDetailsInput,
    @MedusaContext() context: B2BAuditedContext = {},
  ) {
    await (context.transactionManager as any).execute(
      "select id from b2b_company where id = ? and deleted_at is null for update",
      [companyId],
    );
    const service = this.__container__.b2bCompanyService;
    const [before] = await service.list({ id: companyId }, { take: 1 }, context);
    if (!before) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Company not found");
    await this.assertStoreCompanyManager_(before, context);
    const [existing] = await this.__container__.b2bCompanyAddressService.list(
      { company_id: companyId, kind: "billing" },
      { take: 1 },
      context,
    );
    // A custom legal addressee must survive an unrelated display-name change.
    const followName = data.name !== undefined && data.name !== before.name &&
      existing?.company === before.name && data.billing_address?.company === undefined;
    const patch = followName
      ? { ...data.billing_address, company: data.name }
      : data.billing_address;
    const billing = patch && !existing ? newCompanyBilling(data.name ?? before.name, patch) : patch;
    const [company] = data.name !== undefined && data.name !== before.name
      ? await service.update([{ selector: { id: companyId }, data: { name: data.name } }], context)
      : [before];
    return {
      company: await this.baseRepository_.serialize(company),
      billing_address: billing
        ? await this.writeBillingAddress_(companyId, billing, existing, context)
        : existing ? await this.baseRepository_.serialize(existing) : null,
    };
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async saveBillingAddress(
    companyId: string,
    data: any,
    @MedusaContext() context: B2BAuditedContext = {},
  ) {
    // Serialise singleton upserts on the owning Company; the unique index also covers direct service writers.
    await (context.transactionManager as any).execute(
      "select id from b2b_company where id = ? and deleted_at is null for update",
      [companyId],
    );
    const [existing] = await this.__container__.b2bCompanyAddressService.list(
      { company_id: companyId, kind: "billing" },
      { take: 1 },
      context,
    );
    return this.writeBillingAddress_(companyId, data, existing, context);
  }

  private async writeBillingAddress_(companyId: string, data: any, existing: any, context: B2BAuditedContext) {
    const audit = auditOf(context);
    const service = this.__container__.b2bCompanyAddressService;
    const [address] = existing
      ? await service.update(
          [
            {
              selector: { id: existing.id },
              data: { ...data, kind: "billing" },
            },
          ],
          context,
        )
      : await service.create(
          [{ ...data, company_id: companyId, kind: "billing" }],
          context,
        );
    const serialized = await this.baseRepository_.serialize(address);
    recordAddressEvent(
      context,
      companyId,
      serialized,
      existing ? "updated" : "created",
      audit,
    );
    return serialized;
  }

  /** Back-office address write (no default-shipping replacement, kind may move to billing). */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async saveCompanyAddress(
    companyId: string,
    data: any,
    addressId?: string,
    @MedusaContext() context: B2BAuditedContext = {},
  ) {
    const audit = auditOf(context);
    const service = this.__container__.b2bCompanyAddressService;
    if (addressId) {
      const [existing] = await service.list(
        { id: addressId, company_id: companyId },
        { take: 1 },
        context,
      );
      if (!existing)
        throw new MedusaError(MedusaError.Types.NOT_FOUND, "Address not found");
    }
    const [address] = addressId
      ? await service.update([{ selector: { id: addressId }, data }], context)
      : await service.create([{ ...data, company_id: companyId }], context);
    const serialized = await this.baseRepository_.serialize(address);
    recordAddressEvent(
      context,
      companyId,
      serialized,
      addressId ? "updated" : "created",
      audit,
    );
    return serialized;
  }

  /** Company-owned equivalent of native Customer address writes, including atomic default replacement. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async saveCompanyStoreAddress(
    companyId: string,
    data: any,
    addressId?: string,
    @MedusaContext() context: B2BAuditedContext = {},
  ) {
    const audit = auditOf(context);
    const manager = context.transactionManager as any;
    await manager.execute(
      "select pg_advisory_xact_lock(hashtextextended(?, 0))",
      [`b2b-company-address:${companyId}`],
    );
    await manager.execute(
      "select id from b2b_company where id = ? and deleted_at is null for update",
      [companyId],
    );
    const service = this.__container__.b2bCompanyAddressService;
    const [company] = await this.__container__.b2bCompanyService.list(
      { id: companyId },
      { take: 1 },
      context,
    );
    if (!company)
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Company not found");
    const [existing] = addressId
      ? await service.list(
          { id: addressId, company_id: companyId },
          { take: 1 },
          context,
        )
      : data.kind === "billing"
        ? await service.list(
            { company_id: companyId, kind: "billing" },
            { take: 1 },
            context,
          )
        : [];
    if (addressId && !existing)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "Address not found in this company",
      );
    if (existing && data.kind && existing.kind !== data.kind)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Address kind cannot be reassigned",
      );
    // A partial edit by ID can omit kind. Resolve it from the locked address.
    if ((existing?.kind ?? data.kind) === "billing")
      await this.assertStoreCompanyManager_(company, context);
    if (data.is_default_shipping === true) {
      const defaults = await service.list(
        { company_id: companyId, is_default_shipping: true },
        { take: null },
        context,
      );
      const replacements = defaults
        .filter((address: any) => address.id !== existing?.id)
        .map((address: any) => ({
          selector: { id: address.id },
          data: { is_default_shipping: false },
        }));
      if (replacements.length) {
        await service.update(replacements, context);
        // Internal Medusa repositories persist dirty entities without flushing.
        // MikroORM inserts before deferred updates in the next unit-of-work flush:
        // materialize removal from the partial unique index before adding its replacement.
        await manager.flush();
      }
    }
    const [address] = existing
      ? await service.update([{ selector: { id: existing.id }, data }], context)
      : await service.create([{ ...data, company_id: companyId }], context);
    const serialized = await this.baseRepository_.serialize(address);
    recordAddressEvent(
      context,
      companyId,
      serialized,
      existing ? "updated" : "created",
      audit,
    );
    return serialized;
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async removeCompanyStoreAddress(
    companyId: string,
    addressId: string,
    @MedusaContext() context: B2BAuditedContext = {},
  ) {
    const audit = auditOf(context);
    await (context.transactionManager as any).execute(
      "select pg_advisory_xact_lock(hashtextextended(?, 0))",
      [`b2b-company-address:${companyId}`],
    );
    const service = this.__container__.b2bCompanyAddressService;
    const [address] = await service.list(
      { id: addressId, company_id: companyId },
      { take: 1 },
      context,
    );
    if (!address)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "Address not found in this company",
      );
    if (address.kind === "billing")
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Edit the company billing address instead of deleting it",
      );
    await service.softDelete([address.id], context);
    const serialized = await this.baseRepository_.serialize(address);
    recordAddressEvent(context, companyId, serialized, "deleted", audit);
    return serialized;
  }

  /** Caller derives audit actor from native authentication. Company lock serializes
   * demotions with invitation acceptance and membership revocation. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async setCompanyBuyerRole(companyId: string, customerId: string, role: "admin" | "member", @MedusaContext() context: B2BAuditedContext = {}) {
    const actor = context.actor;
    if (!actor?.id || !["user", "customer"].includes(actor.type))
      throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Authenticated role manager required");
    await (context.transactionManager as any).execute("select id from b2b_company where id = ? and deleted_at is null for update", [companyId]);
    const service = this.__container__.b2bBuyerService;
    const members = await service.list({ company_id: companyId, active: true }, { take: null }, context);
    if (actor.type === "customer") {
      const manager = members.find((row: any) => row.customer_id === actor.id);
      if (!manager) throw new MedusaError(MedusaError.Types.FORBIDDEN, "Company Admin access required");
      assertCompanyCapability(manager.role, "members.manage");
    }
    const target = members.find((row: any) => row.customer_id === customerId);
    if (!target) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Active Buyer not found in Company");
    const next = companyRole(role);
    assertNotLastAdministrator(companyRole(target.role), next, members.filter((row: any) => row.role === "admin").length);
    const [updated] = await service.update([{ selector: { id: target.id }, data: { role: next } }], context);
    return await this.baseRepository_.serialize(updated);
  }

  /** Caller validates the native Customer before granting this module-local membership. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async grantBuyer(
    companyId: string,
    customerId: string,
    @MedusaContext() context: B2BAuditedContext = {},
  ) {
    const audit = auditOf(context);
    // Match invitation acceptance and revocation: Company before Buyer.
    await (context.transactionManager as any).execute(
      "select id from b2b_company where id = ? and deleted_at is null for update",
      [companyId],
    );
    await (context.transactionManager as any).execute(
      "select pg_advisory_xact_lock(hashtextextended(?, 0))",
      [`b2b-buyer:${companyId}:${customerId}`],
    );
    const [company] = await this.__container__.b2bCompanyService.list(
      { id: companyId },
      { take: 1 },
      context,
    );
    if (!company)
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Company not found");
    const service = this.__container__.b2bBuyerService;
    const [existing] = await service.list(
      { company_id: companyId, customer_id: customerId },
      { take: 1 },
      context,
    );
    if (existing?.active) return await this.baseRepository_.serialize(existing);
    const previousActive = existing ? !!existing.active : null;
    // Reactivation restores access, never elevated privileges. A deliberate
    // promotion goes through setCompanyBuyerRole and its own checks.
    const requestedRole = companyRole(context.buyer_role ?? "member");
    const role = existing?.role === "member" ? "member" : requestedRole;
    const [buyer] = existing
      ? await service.update(
          [{ selector: { id: existing.id }, data: { active: true, role } }],
          context,
        )
      : await service.create(
          [{ company_id: companyId, customer_id: customerId, active: true, role }],
          context,
        );
    const serialized = await this.baseRepository_.serialize(buyer);
    recordBusinessEvent(
      context,
      B2BEvents.BUYER_GRANTED,
      companyId,
      { type: "buyer", id: serialized.id },
      "granted",
      audit,
      {
        customer_id: customerId,
        from: { active: previousActive },
        to: { active: true },
      },
    );
    return serialized;
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async revokeBuyer(
    companyId: string,
    customerId: string,
    @MedusaContext() context: B2BAuditedContext = {},
  ): Promise<void> {
    const audit = auditOf(context);
    await (context.transactionManager as any).execute(
      "select id from b2b_company where id = ? and deleted_at is null for update", [companyId],
    );
    await (context.transactionManager as any).execute(
      "select pg_advisory_xact_lock(hashtextextended(?, 0))",
      [`b2b-buyer:${companyId}:${customerId}`],
    );
    const service = this.__container__.b2bBuyerService;
    const rows = await service.list(
      { company_id: companyId, customer_id: customerId },
      { take: null },
      context,
    );
    const previouslyActive = rows.filter((row: any) => row.active);
    if (previouslyActive.some((row: any) => companyRole(row.role) === "admin")) {
      // The Company row remains locked through this update, as in setCompanyBuyerRole.
      // An inactive membership or pending invitation cannot take responsibility.
      const administrators = await service.list(
        { company_id: companyId, active: true, role: "admin" },
        { take: null },
        context,
      );
      const successor = administrators.some((row: any) => row.role === "admin" && row.active && row.company_id === companyId && row.customer_id !== customerId);
      if (!successor) throw new MedusaError(MedusaError.Types.CONFLICT, "Keep at least one active Company Admin");
    }
    // A repeated DELETE must not move an established cutoff or cancel a fresh
    // invitation deliberately issued after that revocation.
    const transitions = rows.filter((row: any) => row.active || !row.revoked_at);
    if (!transitions.length) return;
    const revokedAt = new Date();
    await service.update(
      transitions.map((row: any) => ({
        selector: { id: row.id },
        data: { active: false, revoked_at: revokedAt },
      })),
      context,
    );
    const actor = audit?.actor;
    const identified = actor?.id && (actor.type === "user" || actor.type === "customer");
    // Cancel email credentials, never associate identities. The native email
    // is read through the exact revoked Customer ID inside this transaction;
    // accepted history and every other Company remain untouched.
    await (context.transactionManager as any).execute(
      `update b2b_company_invitation set status = 'revoked', revoked_at = ?, revoked_by = ?, revoked_by_type = ?, updated_at = ?
       where company_id = ? and status = 'pending' and deleted_at is null
         and lower(trim(email)) = (select lower(trim(customer.email)) from customer where customer.id = ? and customer.deleted_at is null)`,
      [revokedAt, identified ? actor.id : null, identified ? actor.type : null, revokedAt, companyId, customerId],
    );
    for (const row of previouslyActive)
      recordBusinessEvent(
        context,
        B2BEvents.BUYER_REVOKED,
        companyId,
        { type: "buyer", id: row.id },
        "revoked",
        audit,
        {
          customer_id: customerId,
          from: { active: true },
          to: { active: false },
        },
      );
  }

  /** Current commercial audiences only; group deletion never changes historic Orders. */
  async getCompanyGroupIds(companyId: string): Promise<string[]> {
    const memberships = await this.listCompanyGroupMemberships(
      { company_id: companyId },
      { take: null },
    );
    if (!memberships.length) return [];
    const groups = await this.listCompanyGroups(
      { id: [...new Set(memberships.map((row) => row.company_group_id))] },
      { take: null, select: ["id"] },
    );
    return groups.map((group) => group.id).sort();
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async addCompaniesToGroup(
    groupId: string,
    companyIds: string[],
    @MedusaContext() context: B2BAuditedContext = {},
  ) {
    const audit = auditOf(context);
    await this.lockSalesPortfolio(context);
    await (context.transactionManager as any).execute(
      "select id from b2b_company_group where id = ? and deleted_at is null for update",
      [groupId],
    );
    const [group] = await this.__container__.b2bCompanyGroupService.list(
      { id: groupId },
      { take: 1 },
      context,
    );
    if (!group)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "Company group not found",
      );
    const ids = [...new Set(companyIds)];
    if (ids.length) {
      const companies = await this.__container__.b2bCompanyService.list(
        { id: ids },
        { take: ids.length },
        context,
      );
      if (companies.length !== ids.length)
        throw new MedusaError(
          MedusaError.Types.NOT_FOUND,
          "One or more companies do not exist",
        );
      const existing =
        await this.__container__.b2bCompanyGroupMembershipService.list(
          { company_group_id: groupId, company_id: ids },
          { take: ids.length },
          context,
        );
      const assigned = new Set(existing.map((row: any) => row.company_id));
      const missing = ids.filter((id) => !assigned.has(id));
      const created = missing.length
        ? await this.__container__.b2bCompanyGroupMembershipService.create(
            missing.map((company_id) => ({
              company_id,
              company_group_id: groupId,
            })),
            context,
          )
        : [];
      for (const row of created)
        recordBusinessEvent(
          context,
          B2BEvents.COMPANY_GROUP_COMPANY_ADDED,
          row.company_id,
          { type: "company_group_membership", id: row.id },
          "company_added",
          audit,
          { company_group_id: groupId },
        );
    }
    if (this.salesPortfolioAdapter) {
      // Raw SQL exclusivity checks must include memberships just persisted above.
      await (context.transactionManager as any).flush();
      await this.salesPortfolioAdapter.assertSingle(context);
    }
    return await this.baseRepository_.serialize(group);
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async removeCompaniesFromGroup(
    groupId: string,
    companyIds: string[],
    @MedusaContext() context: B2BAuditedContext = {},
  ): Promise<void> {
    const audit = auditOf(context);
    await this.lockSalesPortfolio(context);
    await (context.transactionManager as any).execute(
      "select id from b2b_company_group where id = ? and deleted_at is null for update",
      [groupId],
    );
    const [group] = await this.__container__.b2bCompanyGroupService.list(
      { id: groupId },
      { take: 1 },
      context,
    );
    if (!group)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "Company group not found",
      );
    if (!companyIds.length) return;
    const rows = await this.__container__.b2bCompanyGroupMembershipService.list(
      { company_group_id: groupId, company_id: [...new Set(companyIds)] },
      { take: companyIds.length },
      context,
    );
    if (rows.length)
      await this.__container__.b2bCompanyGroupMembershipService.softDelete(
        rows.map((row: any) => row.id),
        context,
      );
    for (const row of rows)
      recordBusinessEvent(
        context,
        B2BEvents.COMPANY_GROUP_COMPANY_REMOVED,
        row.company_id,
        { type: "company_group_membership", id: row.id },
        "company_removed",
        audit,
        { company_group_id: groupId },
      );
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async attachCartContext(
    data: {
      cart_id: string;
      company_id: string;
      customer_id: string;
      origin?: "store" | "admin" | "import" | "system" | "legacy";
    },
    @MedusaContext() context: Context = {},
  ) {
    return await this.attachContext_("cart", data, context);
  }

  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async attachOrderContext(
    data: {
      order_id: string;
      company_id: string;
      customer_id?: string | null;
      origin?: "store" | "admin" | "import" | "system" | "legacy";
      snapshot: Record<string, unknown>;
      snapshot_version?: number;
      placed_by_actor_type?: "customer" | "user" | "system" | null;
      placed_by_actor_id?: string | null;
      /** Core placement opened before the native order: bound in the same transaction. */
      placement_id?: string | null;
    },
    @MedusaContext() context: Context = {},
  ) {
    const { placement_id, ...attribution } = data;
    if (placement_id)
      await this.bindOrderPlacement_(
        placement_id,
        attribution.order_id,
        attribution.company_id,
        context,
      );
    return await this.attachContext_("order", attribution, context);
  }

  /** Binds the live placement to its order; idempotent for the same order. */
  @InjectTransactionManager()
  protected async bindOrderPlacement_(
    placementId: string,
    orderId: string,
    companyId: string,
    @MedusaContext() context: Context = {},
  ) {
    await (context.transactionManager as any).execute(
      "select pg_advisory_xact_lock(hashtextextended(?, 0))",
      [`b2b-placement:${placementId}`],
    );
    const service = this.__container__.b2bOrderPlacementService;
    const [placement] = await service.list(
      { id: placementId },
      { take: 1 },
      context,
    );
    if (!placement) {
      // Replay of an order attributed before placements became durable: its
      // closed placement is not reopened, the attribution already classifies it.
      const [attributed] = await this.__container__.b2bOrderContextService.list(
        { order_id: orderId, company_id: companyId },
        { take: 1 },
        context,
      );
      if (attributed) return;
    }
    if (
      !placement ||
      placement.company_id !== companyId ||
      (placement.order_id && placement.order_id !== orderId)
    )
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "Company order placement does not match this order",
      );
    if (!placement.order_id)
      await service.update(
        [{ selector: { id: placement.id }, data: { order_id: orderId } }],
        context,
      );
  }

  @InjectTransactionManager()
  protected async attachContext_(
    kind: "cart" | "order",
    data: any,
    @MedusaContext() context: Context = {},
  ) {
    const field = `${kind}_id`;
    // Resource-scoped lock also protects an attribution that does not exist yet.
    await (context.transactionManager as any).execute(
      "select pg_advisory_xact_lock(hashtextextended(?, 0))",
      [`b2b-${kind}:${data[field]}`],
    );
    const service =
      this.__container__[
        kind === "cart" ? "b2bCartContextService" : "b2bOrderContextService"
      ];
    const [existing] = await service.list(
      { [field]: data[field] },
      { take: 1 },
      context,
    );
    if (existing) {
      if (existing.company_id !== data.company_id)
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          "Business resource already attributed to another company",
        );
      if (
        kind === "order" &&
        !existing.placed_by_actor_type &&
        data.placed_by_actor_type
      ) {
        await service.update(
          [
            {
              selector: { id: existing.id },
              data: {
                placed_by_actor_type: data.placed_by_actor_type,
                placed_by_actor_id: data.placed_by_actor_id ?? null,
              },
            },
          ],
          context,
        );
      }
      return {
        context: await this.baseRepository_.serialize(existing),
        created: false,
      };
    }
    const [company] = await this.__container__.b2bCompanyService.list(
      { id: data.company_id },
      { take: 1 },
      context,
    );
    if (!company)
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Company not found");
    const [created] = await service.create(
      [{ origin: "system", ...data }],
      context,
    );
    return {
      context: await this.baseRepository_.serialize(created),
      created: true,
    };
  }

  /** Places the single purchase hold of a Company Cart. Core checks attribution only
   * (CartContext owner, existing Company; not the active status): the caller must hold
   * the native cart_id lock and prove access and an open Cart (active Company, not
   * completed, no order) before calling, as holdCompanyCart does. Same holder replays
   * are idempotent. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async holdCart(
    data: HoldCartInput,
    @MedusaContext() context: Context = {},
  ): Promise<HoldCartResult> {
    requireHoldText(data, [
      "cart_id",
      "company_id",
      "holder_module",
      "holder_ref",
    ]);
    await this.lockCartHold_(data.cart_id, context);
    const [binding] = await this.__container__.b2bCartContextService.list(
      { cart_id: data.cart_id },
      { take: 1 },
      context,
    );
    if (!binding || binding.company_id !== data.company_id)
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "Resource not available in this company",
      );
    const [company] = await this.__container__.b2bCompanyService.list(
      { id: data.company_id },
      { take: 1 },
      context,
    );
    if (!company)
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Company not found");
    const service = this.__container__.b2bCartHoldService;
    const [existing] = await service.list(
      { cart_id: data.cart_id },
      { take: 1 },
      context,
    );
    if (existing && existing.state !== "released") {
      if (sameHolder(existing, data))
        return {
          hold: toCartHoldDTO(await this.baseRepository_.serialize(existing)),
          created: false,
        };
      assertPurchaseOpen(cartPurchaseState(existing));
    }
    const values = {
      company_id: data.company_id,
      holder_module: data.holder_module,
      holder_ref: data.holder_ref,
      state: "pending",
      held_at: new Date(),
      committed_at: null,
      released_at: null,
    };
    // One durable row per Cart: a released hold is taken over, never duplicated.
    const [hold] = existing
      ? await service.update(
          [{ selector: { id: existing.id }, data: values }],
          context,
        )
      : await service.create([{ cart_id: data.cart_id, ...values }], context);
    return {
      hold: toCartHoldDTO(await this.baseRepository_.serialize(hold)),
      created: true,
    };
  }

  /** pending -> committed, by its holder only. Irreversible; replay returns the committed hold. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async commitHold(
    data: CartHoldTransitionInput,
    @MedusaContext() context: Context = {},
  ): Promise<CartHoldDTO> {
    const hold = await this.ownedHold_(data, context);
    if (hold.state === "committed")
      return toCartHoldDTO(await this.baseRepository_.serialize(hold));
    if (hold.state === "released")
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        "Released cart hold cannot be committed",
        CART_HOLD_RELEASED,
      );
    const [committed] = await this.__container__.b2bCartHoldService.update(
      [
        {
          selector: { id: hold.id },
          data: { state: "committed", committed_at: new Date() },
        },
      ],
      context,
    );
    return toCartHoldDTO(await this.baseRepository_.serialize(committed));
  }

  /** pending -> released, by its holder only. A committed hold is never released. */
  @InjectManager()
  @EmitEvents()
  @InjectTransactionManager()
  async releaseHold(
    data: CartHoldTransitionInput,
    @MedusaContext() context: Context = {},
  ): Promise<CartHoldDTO> {
    const hold = await this.ownedHold_(data, context);
    if (hold.state === "released")
      return toCartHoldDTO(await this.baseRepository_.serialize(hold));
    if (hold.state === "committed") assertPurchaseOpen("transferred");
    const [released] = await this.__container__.b2bCartHoldService.update(
      [
        {
          selector: { id: hold.id },
          data: { state: "released", released_at: new Date() },
        },
      ],
      context,
    );
    return toCartHoldDTO(await this.baseRepository_.serialize(released));
  }

  /** No hold or a released hold means `open`. Read from the database on every call. */
  @InjectManager()
  async getPurchaseState(
    cartId: string,
    @MedusaContext() context: Context = {},
  ): Promise<CartPurchaseStateDTO> {
    const [hold] = await this.__container__.b2bCartHoldService.list(
      { cart_id: cartId },
      { take: 1 },
      context,
    );
    const state = cartPurchaseState(hold);
    return {
      cart_id: cartId,
      state,
      company_id: state === "open" ? null : hold.company_id,
      holder_module: state === "open" ? null : hold.holder_module,
      holder_ref: state === "open" ? null : hold.holder_ref,
    };
  }

  @InjectTransactionManager()
  protected async ownedHold_(
    data: CartHoldTransitionInput,
    @MedusaContext() context: Context = {},
  ) {
    requireHoldText(data, ["cart_id", "holder_module", "holder_ref"]);
    await this.lockCartHold_(data.cart_id, context);
    const [hold] = await this.__container__.b2bCartHoldService.list(
      { cart_id: data.cart_id },
      { take: 1 },
      context,
    );
    if (!hold || (!sameHolder(hold, data) && hold.state === "released"))
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Cart hold not found");
    if (!sameHolder(hold, data)) assertPurchaseOpen(cartPurchaseState(hold));
    return hold;
  }

  @InjectTransactionManager()
  protected async lockCartHold_(
    cartId: string,
    @MedusaContext() context: Context = {},
  ): Promise<void> {
    // Same key as CartContext attribution: holds and attribution of one Cart are serialised.
    await (context.transactionManager as any).execute(
      "select pg_advisory_xact_lock(hashtextextended(?, 0))",
      [`b2b-cart:${cartId}`],
    );
  }

  // DML names include the b2b prefix; the public CRUD methods use the keys above.
  // eslint-disable-next-line @medusajs/service-methods-must-be-async -- Native IModuleService requires a synchronous ModuleJoinerConfig.
  __joinerConfig() {
    return defineJoinerConfig("b2b_core", {
      models: [
        Company,
        CompanyAddress,
        Buyer,
        CartContext,
        CartActivity,
  CheckoutAttempt,
        CartHold,
        OrderContext,
        CompanyGroup,
        CompanyGroupMembership,
      ],
      alias: [
        {
          name: ["b2b_company_group", "b2b_company_groups"],
          entity: "B2bCompanyGroup",
          args: { methodSuffix: "CompanyGroups" },
        },
        {
          name: [
            "b2b_company_group_membership",
            "b2b_company_group_memberships",
          ],
          entity: "B2bCompanyGroupMembership",
          args: { methodSuffix: "CompanyGroupMemberships" },
        },
        {
          name: ["b2b_company", "b2b_companies"],
          entity: "B2bCompany",
          args: { methodSuffix: "Companies" },
        },
        {
          name: ["b2b_company_address", "b2b_company_addresses"],
          entity: "B2bCompanyAddress",
          args: { methodSuffix: "CompanyAddresses" },
        },
        {
          name: ["b2b_buyer", "b2b_buyers"],
          entity: "B2bBuyer",
          args: { methodSuffix: "Buyers" },
        },
        {
          name: ["b2b_cart_context", "b2b_cart_contexts"],
          entity: "B2bCartContext",
          args: { methodSuffix: "CartContexts" },
        },
        {
          name: ["b2b_cart_hold", "b2b_cart_holds"],
          entity: "B2bCartHold",
          args: { methodSuffix: "CartHolds" },
        },
        {
          name: ["b2b_order_context", "b2b_order_contexts"],
          entity: "B2bOrderContext",
          args: { methodSuffix: "OrderContexts" },
        },
      ],
    });
  }
}

export default B2BCoreService;
