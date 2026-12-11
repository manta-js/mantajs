import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import type { MedusaContainer } from "@medusajs/framework/types";
import { guardCompanyCartMutation } from "@mantajs/core/workflows";
import { COMPANY_CREDIT_MODULE } from "../../modules/company-credit";
import type CompanyCreditModuleService from "../../modules/company-credit/service";
import type {
  ManualTransactionInput,
  OpenAccountInput,
  UpdateAccountInput,
} from "../../modules/company-credit/service";
import {
  assertNoLivePaymentSession,
  ownCreditLines,
  planCreditSelection,
  type CreditLineLike,
} from "../../lib/cart-credit";

export const creditService = (container: MedusaContainer) =>
  container.resolve<CompanyCreditModuleService>(COMPANY_CREDIT_MODULE);

export type CartCreditIdentity = { company_id: string; cart_id: string; customer_id: string };

/** Credit lines, totals and payment sessions; Core `cartFields` has no credit lines. */
export const readCartCredit = async (container: MedusaContainer, cartId: string) => {
  const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph(
    {
      entity: "cart",
      fields: [
        "id",
        "currency_code",
        "completed_at",
        "total",
        "subtotal",
        "credit_line_total",
        "credit_lines.*",
        "payment_collection.id",
        "payment_collection.payment_sessions.id",
        "payment_collection.payment_sessions.status",
      ],
      filters: { id: cartId },
    },
    { throwIfKeyNotFound: true },
  );
  return data[0] as {
    id: string;
    currency_code: string;
    completed_at: unknown;
    total: unknown;
    subtotal: unknown;
    credit_lines: CreditLineLike[] | null;
    payment_collection?: { id: string; payment_sessions?: { status?: string | null }[] | null } | null;
  };
};

export const findAccount = async (container: MedusaContainer, companyId: string, currency: string) => {
  const [account] = await creditService(container).listCompanyCreditAccounts(
    { company_id: companyId, currency_code: String(currency).toLowerCase() },
    { take: 1 },
  );
  return account ?? null;
};

// ------------------------------------------------------------------- cart flow

/**
 * Runs under the native `cart_id` lock: Core guard, then a fresh read.
 * Estimate only: it plans the plugin's own line and never holds funds.
 */
export const prepareCreditSelectionStep = createStep(
  "company-credit-prepare-selection",
  async (input: CartCreditIdentity & { amount?: number }, { container }) => {
    await guardCompanyCartMutation(container, input);
    if (!(await creditService(container).isFeatureEnabled()))
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Company credit is disabled");
    const cart = await readCartCredit(container, input.cart_id);
    assertNoLivePaymentSession(cart.payment_collection?.payment_sessions);
    const account = await findAccount(container, input.company_id, cart.currency_code);
    if (!account)
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This company has no credit account in the cart currency");
    if (ownCreditLines(cart.credit_lines).some((line) => line.reference_id !== account.id))
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Remove the company credit from this cart first");
    const plan = planCreditSelection({ available: account.balance, cart, requested: input.amount, checkout_registry: container.resolve<{ extensions?: unknown }>("b2b_core").extensions });
    return new StepResponse({ account_id: account.id, ...plan });
  },
);

export const prepareCreditRemovalStep = createStep(
  "company-credit-prepare-removal",
  async (input: CartCreditIdentity, { container }) => {
    await guardCompanyCartMutation(container, input);
    const cart = await readCartCredit(container, input.cart_id);
    const own = ownCreditLines(cart.credit_lines);
    if (own.length) assertNoLivePaymentSession(cart.payment_collection?.payment_sessions);
    // Allowed while the feature is off, so a buyer is never stuck with a line.
    return new StepResponse({ delete_line_ids: own.map((line) => line.id) });
  },
);

type Committed = { account_id: string; receipt_id?: string; replayed: boolean };

const reverse = async (container: MedusaContainer, committed: Committed[] | undefined) => {
  // Newest first, each by its exact receipt.
  for (const entry of [...(committed ?? [])].reverse())
    if (entry.receipt_id && !entry.replayed)
      await creditService(container).reverseReceipt({ account_id: entry.account_id, receipt_id: entry.receipt_id });
};

// -------------------------------------------------------------------- admin

export const openAccountStep = createStep(
  "company-credit-open-account",
  async (input: OpenAccountInput, { container }) => {
    const account = await creditService(container).openAccountWithLedger(input);
    return new StepResponse(account, account.id);
  },
  async (id, { container }) => {
    if (!id) return;
    // Only reached when a later step fails in the same workflow: no other writer knows the id yet.
    const service = creditService(container);
    const transactions = await service.listCompanyCreditTransactions({ account_id: id }, { take: null });
    const receipts = await service.listCompanyCreditLedgerReceipts({ account_id: id }, { take: null });
    await service.deleteCompanyCreditLedgerReceipts(receipts.map((row: any) => row.id));
    await service.deleteCompanyCreditTransactions(transactions.map((row: any) => row.id));
    await service.deleteCompanyCreditAccounts(id);
  },
);

/**
 * Company must exist; credit accounts belong to a Company, never to a Customer,
 * and use the Company's canonical currency.
 */
export const assertCompanyExistsStep = createStep(
  "company-credit-assert-company",
  async (input: { company_id: string; currency_code: string }, { container }) => {
    const { data } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({ entity: "company", fields: ["id", "currency_code"], filters: { id: input.company_id } });
    const company = data[0] as { id: string; currency_code?: string | null } | undefined;
    if (!company) throw new MedusaError(MedusaError.Types.NOT_FOUND, `Company ${input.company_id} was not found`);
    const canonical = typeof company.currency_code === "string" ? company.currency_code.toLowerCase() : "";
    if (!canonical || canonical !== input.currency_code.toLowerCase())
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `A credit account for company ${input.company_id} must use its currency${canonical ? ` (${canonical.toUpperCase()})` : ""}`,
      );
    return new StepResponse(true);
  },
);

export const updateAccountStep = createStep(
  "company-credit-update-account",
  async (input: UpdateAccountInput, { container }) => {
    return new StepResponse(await creditService(container).updateAccount(input));
  },
);

export const manualTransactionStep = createStep(
  "company-credit-manual-transaction",
  async (input: ManualTransactionInput, { container }) => {
    const result = await creditService(container).recordManualTransaction(input);
    return new StepResponse(result, [
      { account_id: input.account_id, receipt_id: result.receipt_id, replayed: result.replayed },
    ]);
  },
  (committed, { container }) => reverse(container, committed),
);
