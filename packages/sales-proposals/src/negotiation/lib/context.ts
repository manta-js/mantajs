import { deliveryDeferred } from "./deferred-delivery";
import { projectDraftCommercial } from "./commercial-acceptance";
import { assertNegotiationOrigin } from "./features";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { requireCompany } from "@mantajs/core/lib/context";
import PropositionService from "../../modules/b2b-proposition-management/service";
import { publicSnapshot } from "./policy";
import { quoteExpired } from "./quote-policy";
import { isStoreVisible, lifecycleView } from "./lifecycle";
import {
  adminFollowupView,
  schedulePaymentDue,
  storeFollowup,
} from "./followup";
import { historySnapshot, storeHistory, storePropositionBase } from "./cart-transfer-policy";
import { holdsPropositionLease, withPropositionLease } from "./lease";
import { paymentCapability } from "./payment-capability";
import { linkedOrderPayment } from "./payment-status";
export const service = (scope: MedusaContainer) =>
  scope.resolve<PropositionService>("b2b_proposition_management");
export const b2b = (scope: MedusaContainer) => scope.resolve<any>("b2b_core");
export const query = (scope: MedusaContainer) =>
  scope.resolve(ContainerRegistrationKeys.QUERY);
export function unavailable(): never {
  throw new MedusaError(MedusaError.Types.NOT_FOUND, "Proposition not found");
}
export const orderFields = [
  "id",
  "display_id",
  "version",
  "status",
  "is_draft_order",
  "customer_id",
  "region_id",
  "sales_channel_id",
  "email",
  "currency_code",
  "metadata",
  "subtotal",
  "total",
  "tax_total",
  "discount_total",
  "credit_line_total",
  "shipping_total",
  "shipping_subtotal",
  "shipping_tax_total",
  "item_subtotal",
  "item_tax_total",
  "item_total",
  "original_total",
  "original_subtotal",
  "items.*",
  "items.tax_lines.*",
  "items.adjustments.*",
  "shipping_methods.*",
  "shipping_methods.tax_lines.*",
  "shipping_methods.adjustments.*",
  "shipping_address.*",
  "billing_address.*",
  "promotions.*",
  "payment_collections.*",
  "payment_collections.payment_sessions.*",
  "payment_collections.payments.*",
];
export async function order(scope: MedusaContainer, id: string) {
  const { data } = await query(scope).graph(
    { entity: "order", fields: orderFields, filters: { id } },
    { throwIfKeyNotFound: true },
  );
  return data[0] as any;
}
export async function getProposition(
  scope: MedusaContainer,
  companyId: string,
  id: string,
  customerId?: string,
  store = false,
) {
  if (store) await requireCompany(scope, companyId, customerId);
  else await b2b(scope).retrieveCompany(companyId);
  const p = await service(scope)
    .retrieveProposition(id)
    .catch(() => null);
  if (!p || p.company_id !== companyId) unavailable();
  assertNegotiationOrigin(scope, p.origin);
  if (store && !isStoreVisible(p)) unavailable();
  return p;
}
export async function project(
  scope: MedusaContainer,
  p: any,
  store = false,
  resolvedPolicy?: any,
  bankProjection?: any,
  customerId?: string,
) {
  let history: any[] = p.history ?? [];
  if (p.transfer_id && (!store || p.origin === "customer") &&
      history.some(entry => entry.action === "transferred" && !entry.snapshot)) {
    const [transfer] = await service(scope).listCartTransfers(
      { id: p.transfer_id, company_id: p.company_id, proposition_id: p.id },
      { take: 1 },
    );
    const archived = transfer?.snapshot as Record<string, unknown> | undefined;
    const snapshot = historySnapshot(archived?.original_cart ?? archived);
    if (snapshot) history = history.map(entry =>
      entry.action === "transferred" && !entry.snapshot ? { ...entry, snapshot } : entry,
    );
  }
  const draft = store
    ? (p.published_snapshot ?? { items: [], total: 0, currency_code: null })
    : publicSnapshot(await order(scope, p.draft_order_id));
  const payments = paymentCapability(scope);
  const policy =
    resolvedPolicy ??
    (payments
      ? await payments.getPaymentPolicy(scope, p.company_id, p.draft_order_id)
      : null);
  const payment_options = (policy?.payment_options ?? []).flatMap(
    (method: any) => {
      try {
        return [
          {
            ...method,
            schedule_preview: payments.buildSchedule(
              method,
              Number(draft.total),
              draft.currency_code,
              new Date().toISOString(),
            ),
          },
        ];
      } catch {
        return [];
      }
    },
  );
  const payment_schedule =
    p.status === "confirmed" && payments
      ? await payments.getOrderSchedule(scope, p.order_id).catch(() => null)
      : null;
  const bank_transfer_state = bankProjection
    ? bankProjection.state
    : payments
      ? await payments.getBankTransferState(scope, p.draft_order_id)
      : null;
  const bank_transfer_settings =
    bankProjection?.settings ??
    bank_transfer_state?.settings ??
    (payments ? await payments.getBankSettings(scope) : null);
  const bank_transfer_proofs = bankProjection
    ? bankProjection.proofs
    : bank_transfer_state
      ? bank_transfer_state.proof
        ? [bank_transfer_state.proof]
        : []
      : payments
        ? await payments.listBankTransferProofs(scope, p.draft_order_id)
        : [];
  return {
    // Store reads an explicit allowlist; Admin keeps the full row.
    ...(store ? storePropositionBase(p) : p),
    ...lifecycleView(p),
    delivery_deferred: deliveryDeferred(p),
    ...await projectDraftCommercial(scope, p, customerId),
    bank_transfer_settings,
    bank_transfer_state,
    bank_transfer_proofs,
    published_snapshot: undefined,
    draft_order: draft,
    payment_options,
    payment_policy_version: policy?.version ?? null,
    payment_schedule,
    payment: await linkedOrderPayment(scope, p),
    // Store learns only who is expected to act; assignee, due date and journal stay Admin.
    followup: (store ? storeFollowup : adminFollowupView)(p, {
      payment_due: schedulePaymentDue(payment_schedule),
    }),
    expired: quoteExpired(p),
    messages: (
      await service(scope).listQuoteMessages(
        { quote_id: p.id },
        { take: 100, order: { created_at: "DESC", id: "DESC" } },
      )
    ).reverse(),
    history: store ? storeHistory(history, p.origin) : history,
  };
}
/** Redis only queues callers; the PostgreSQL lease is the exclusion. A job outliving the
 * Redis TTL still holds the lease, so a second caller gets `proposition_busy`. */
export async function locked<T>(
  scope: MedusaContainer,
  id: string,
  job: () => Promise<T>,
): Promise<T> {
  if (holdsPropositionLease(id)) return job();
  return scope
    .resolve<any>(Modules.LOCKING)
    .execute(`proposition:${id}`, () => withPropositionLease(scope, id, job), {
      timeout: 15,
      expire: 90,
    });
}
export function appendHistory(
  p: any,
  action: string,
  actor: string,
  extra: any = {},
) {
  return [
    ...(p.history ?? []),
    {
      action,
      revision: p.revision,
      actor_id: actor,
      created_at: new Date().toISOString(),
      ...extra,
    },
  ];
}
const addressKeys = [
  "first_name",
  "last_name",
  "company",
  "address_1",
  "address_2",
  "city",
  "province",
  "postal_code",
  "country_code",
  "phone",
];
export async function companyAddress(
  scope: MedusaContainer,
  companyId: string,
  kind: "billing" | "shipping",
  id?: string,
) {
  const entries = await b2b(scope).listCompanyAddresses(
    { company_id: companyId, kind, ...(id ? { id } : {}) },
    { take: 1, order: { created_at: "ASC" } },
  );
  if (!entries[0])
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Select a company-owned ${kind} address`,
    );
  return Object.fromEntries(
    addressKeys
      .filter((k) => entries[0][k] !== undefined && entries[0][k] !== null)
      .map((k) => [k, entries[0][k]]),
  );
}
