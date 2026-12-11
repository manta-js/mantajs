import { cancelCompletedCheckoutFlow, compensateCancelledCheckoutFlow, type CancellationPort, type CancellationReceipt } from "../../lib/cancel-flow";
import {
  InjectManager,
  InjectTransactionManager,
  MathBN,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import type { Context } from "@medusajs/framework/types";
import type { EntityManager } from "@medusajs/framework/mikro-orm/postgresql";
import {
  CompanyCreditAccount,
  CompanyCreditCheckout,
  CompanyCreditLedgerReceipt,
  CompanyCreditSetting,
  CompanyCreditTransaction,
} from "./models";
import { activeHolds, applyLedgerEntries, ledgerRequestHash, receiptIdFor, toNumber } from "../../lib/ledger";
import {
  compensateCheckoutFlow,
  completeCheckoutFlow,
  parseCheckoutReceipt,
  prepareCheckoutFlow,
  type CheckoutLedgerPort,
  type CheckoutRecord,
  type PrepareRequest,
} from "../../lib/checkout-flow";
import { assertLedgerEntries, normalizeCurrency, type LedgerEntryInput, type ManualType } from "../../lib/validation";

type Ctx = Context<EntityManager>;
type Receipt = { id: string; request_hash: string };
type Account = { id: string; company_id: string; currency_code: string; balance: unknown };

export type OpenAccountInput = {
  company_id: string;
  currency_code: string;
  opening_balance: number;
  metadata?: Record<string, unknown> | null;
  created_by: string | null;
};
export type UpdateAccountInput = {
  id: string;
  metadata?: Record<string, unknown> | null;
  /** Optimistic check against the available balance, under the account lock. */
  expected_balance?: number;
};
export type ManualTransactionInput = {
  account_id: string;
  type: ManualType;
  amount: number;
  expected_balance: number;
  idempotency_key: string;
  description?: string | null;
  created_by: string | null;
};
export type LedgerResult = {
  transactions: Array<{ id: string; type: string; amount: unknown; hold_id?: string | null }>;
  balance: number;
  receipt_id?: string;
  replayed: boolean;
};

const conflict = (message: string): never => {
  throw new MedusaError(MedusaError.Types.CONFLICT, message);
};
const FEATURE_KEY = "company-credit";

/**
 * Company credit ledger. `balance` is the available amount; active holds are
 * already deducted from it. Every balance change goes through `commit_`, under
 * a row lock on the account, together with its journal entries and receipt.
 */
class CompanyCreditModuleService extends MedusaService({
  CompanyCreditAccount,
  CompanyCreditCheckout,
  CompanyCreditLedgerReceipt,
  CompanyCreditSetting,
  CompanyCreditTransaction,
}) {
  // ---------------------------------------------------------------- accounts

  @InjectManager()
  async openAccountWithLedger(input: OpenAccountInput, @MedusaContext() context: Ctx = {}) {
    return this.openAccountWithLedger_(input, context);
  }

  @InjectTransactionManager()
  protected async openAccountWithLedger_(input: OpenAccountInput, @MedusaContext() context: Ctx = {}) {
    const currency_code = normalizeCurrency(input.currency_code);
    const opening = input.opening_balance;
    if (typeof opening !== "number" || !Number.isFinite(opening) || opening < 0)
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "opening_balance must be a finite nonnegative number");
    const [existing] = await this.listCompanyCreditAccounts(
      { company_id: input.company_id, currency_code },
      { take: 1 },
      context,
    );
    if (existing) conflict(`Company ${input.company_id} already has a ${currency_code.toUpperCase()} credit account`);
    const account = await this.createCompanyCreditAccounts(
      { company_id: input.company_id, currency_code, balance: 0, metadata: input.metadata ?? null },
      context,
    );
    if (opening > 0)
      await this.commit_(
        account as Account,
        [
          {
            type: "credit",
            amount: opening,
            description: "Opening balance",
            reference_type: "opening_balance",
            reference_id: account.id,
            created_by: input.created_by,
          },
        ],
        undefined,
        context,
      );
    return this.retrieveCompanyCreditAccount(account.id, {}, context);
  }

  /** Company and currency are immutable; balances only move through journal entries. */
  @InjectManager()
  async updateAccount(input: UpdateAccountInput, @MedusaContext() context: Ctx = {}) {
    return this.updateAccount_(input, context);
  }

  @InjectTransactionManager()
  protected async updateAccount_(input: UpdateAccountInput, @MedusaContext() context: Ctx = {}) {
    const account = await this.lockAccount_(input.id, context);
    if (input.expected_balance !== undefined && !MathBN.eq(account.balance as any, input.expected_balance))
      conflict("The available balance changed. Reload the account and try again.");
    if (input.metadata === undefined) return account;
    return this.updateCompanyCreditAccounts({ id: account.id, metadata: input.metadata }, context);
  }

  /** Amount currently held (not yet consumed nor released) per account. */
  @InjectManager()
  async heldAmounts(accountIds: string[], @MedusaContext() context: Ctx = {}) {
    const result = new Map<string, number>();
    if (!accountIds.length) return result;
    const rows = await this.listCompanyCreditTransactions(
      { account_id: accountIds, type: ["hold", "hold_release"] },
      { take: null, select: ["id", "type", "amount", "hold_id", "account_id"] },
      context,
    );
    for (const id of accountIds) {
      const holds = activeHolds(rows.filter((row: any) => row.account_id === id) as any);
      result.set(id, [...holds.values()].reduce((sum, amount) => MathBN.add(sum, amount).toNumber(), 0));
    }
    return result;
  }

  // ------------------------------------------------------------ manual entries

  @InjectManager()
  async recordManualTransaction(input: ManualTransactionInput, @MedusaContext() context: Ctx = {}) {
    return this.recordManualTransaction_(input, context);
  }

  @InjectTransactionManager()
  protected async recordManualTransaction_(input: ManualTransactionInput, @MedusaContext() context: Ctx = {}) {
    if (input.type !== "credit" && input.type !== "debit")
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Manual transactions are credit or debit");
    const account = await this.lockAccount_(input.account_id, context);
    const entries: LedgerEntryInput[] = [
      {
        type: input.type,
        amount: input.amount,
        description: input.description ?? (input.type === "credit" ? "Manual credit" : "Manual debit"),
        reference_type: "manual_adjustment",
        reference_id: account.id,
        created_by: input.created_by,
      },
    ];
    const receipt = {
      id: receiptIdFor(`manual:${account.id}:${input.idempotency_key}`),
      request_hash: ledgerRequestHash({
        account_id: account.id,
        currency_code: account.currency_code,
        expected_balance: input.expected_balance,
        entries,
      }),
    };
    // A replay returns the original result even though the balance has moved since.
    const replay = await this.replay_(account, receipt, context);
    if (replay) return replay;
    if (!MathBN.eq(account.balance as any, input.expected_balance))
      conflict("The available balance changed. Reload the account and try again.");
    return this.commit_(account, entries, receipt, context);
  }

  // ------------------------------------------------------------------ feature

  /** A missing setting row means enabled. */
  @InjectManager()
  async isFeatureEnabled(@MedusaContext() context: Ctx = {}) {
    const [setting] = await this.listCompanyCreditSettings({ key: FEATURE_KEY }, { take: 1 }, context);
    return setting ? setting.enabled !== false : true;
  }

  @InjectManager()
  async setFeatureEnabled(enabled: boolean, @MedusaContext() context: Ctx = {}) {
    return this.setFeatureEnabled_(enabled, context);
  }

  @InjectTransactionManager()
  protected async setFeatureEnabled_(enabled: boolean, @MedusaContext() context: Ctx = {}) {
    if (typeof enabled !== "boolean")
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "enabled must be a boolean");
    const [setting] = await this.listCompanyCreditSettings({ key: FEATURE_KEY }, { take: 1 }, context);
    if (setting) await this.updateCompanyCreditSettings({ id: setting.id, enabled }, context);
    else await this.createCompanyCreditSettings({ key: FEATURE_KEY, enabled }, context);
    return enabled;
  }

  // ---------------------------------------------------------------- checkout

  /**
   * Core checkout saga. Each call is one transaction holding the account row
   * lock; the checkout row, its hold or debit and their receipts commit together.
   */
  @InjectManager()
  async prepareCheckout(input: PrepareRequest, @MedusaContext() context: Ctx = {}) {
    return this.prepareCheckout_(input, context);
  }

  @InjectTransactionManager()
  protected async prepareCheckout_(input: PrepareRequest, @MedusaContext() context: Ctx = {}) {
    await this.lockAccount_(input.account_id, context);
    return prepareCheckoutFlow(this.checkoutPort_(context), input);
  }

  @InjectManager()
  async completeCheckout(input: { receipt: unknown; order_id: string }, @MedusaContext() context: Ctx = {}) {
    return this.completeCheckout_(input, context);
  }

  @InjectTransactionManager()
  protected async completeCheckout_(input: { receipt: unknown; order_id: string }, @MedusaContext() context: Ctx = {}) {
    // The receipt only names the account; the flow checks it against the stored checkout.
    await this.lockAccount_(parseCheckoutReceipt(input.receipt).account_id, context);
    return completeCheckoutFlow(this.checkoutPort_(context), input);
  }

  @InjectManager()
  async compensateCheckout(input: { receipt: unknown }, @MedusaContext() context: Ctx = {}) {
    return this.compensateCheckout_(input, context);
  }

  @InjectTransactionManager()
  protected async compensateCheckout_(input: { receipt: unknown }, @MedusaContext() context: Ctx = {}) {
    // A missing account leaves nothing to undo: the flow then finds no checkout.
    await this.lockAccountRow_(parseCheckoutReceipt(input.receipt).account_id, context);
    return compensateCheckoutFlow(this.checkoutPort_(context), input);
  }

  /** Native cancellation hook: one transaction for every completed own checkout. */
  @InjectManager()
  async cancelOrderCredit(orderId: string, @MedusaContext() context: Ctx = {}) {
    return this.cancelOrderCredit_(orderId, context);
  }

  @InjectTransactionManager()
  protected async cancelOrderCredit_(orderId: string, @MedusaContext() context: Ctx = {}): Promise<CancellationReceipt[]> {
    const rows = await this.listCompanyCreditCheckouts({ order_id: orderId, state: "completed" }, { take: null }, context);
    // Consistent lock order across multi-account operations.
    for (const id of [...new Set(rows.map(row => row.account_id))].sort()) await this.lockAccount_(id, context);
    const receipts: CancellationReceipt[] = [];
    for (const row of rows) {
      const receipt = await cancelCompletedCheckoutFlow(this.cancellationPort_(context), { checkout_id: row.id, order_id: orderId });
      if (receipt) receipts.push(receipt);
    }
    return receipts;
  }

  @InjectManager()
  async reverseCancelledOrderCredit(receipts: CancellationReceipt[], @MedusaContext() context: Ctx = {}) {
    return this.reverseCancelledOrderCredit_(receipts, context);
  }

  @InjectTransactionManager()
  protected async reverseCancelledOrderCredit_(receipts: CancellationReceipt[], @MedusaContext() context: Ctx = {}) {
    for (const id of [...new Set(receipts.map(row => row.account_id))].sort()) await this.lockAccount_(id, context);
    for (const receipt of [...receipts].reverse()) await compensateCancelledCheckoutFlow(this.cancellationPort_(context), receipt);
  }

  protected cancellationPort_(context: Ctx): CancellationPort {
    return {
      ...this.checkoutPort_(context),
      credit: async ({ account_id, amount, order_id, ledger_key }) => {
        const account = await this.lockAccount_(account_id, context);
        const result = await this.ledgerOnce_(account, [{ type: "credit", amount, reference_type: "order_cancellation", reference_id: order_id, description: "Credit restored after order cancellation" }], ledger_key, context);
        return { receipt_id: result.receipt_id! };
      },
    };
  }

  /** Ledger port bound to the caller's transaction. */
  protected checkoutPort_(context: Ctx): CheckoutLedgerPort {
    return {
      find: async (id) => {
        const [row] = await this.listCompanyCreditCheckouts({ id }, { take: 1, options: { refresh: true } } as any, context);
        if (!row) return null;
        return {
          id: row.id,
          request_hash: row.request_hash,
          account_id: row.account_id,
          cart_id: row.cart_id,
          amount: toNumber(row.amount as any),
          generation: row.generation,
          state: row.state as CheckoutRecord["state"],
          hold_id: row.hold_id,
          hold_receipt_id: row.hold_receipt_id,
          consume_receipt_id: row.consume_receipt_id ?? null,
          order_id: row.order_id ?? null,
          cancel_receipt_id: row.cancel_receipt_id ?? null,
          cancel_generation: row.cancel_generation ?? 0,
        };
      },
      save: async (record) => {
        const [row] = await this.listCompanyCreditCheckouts({ id: record.id }, { take: 1 }, context);
        if (row) await this.updateCompanyCreditCheckouts(record, context);
        else await this.createCompanyCreditCheckouts(record, context);
      },
      hold: async ({ account_id, cart_id, amount, ledger_key }) => {
        const account = await this.lockAccount_(account_id, context);
        const entries: LedgerEntryInput[] = [
          { type: "hold", amount, description: "Checkout hold", reference_type: "cart", reference_id: cart_id },
        ];
        const result = await this.ledgerOnce_(account, entries, ledger_key, context);
        return { hold_id: result.transactions[0].id, receipt_id: result.receipt_id! };
      },
      consume: async ({ account_id, hold_id, order_id, amount, ledger_key }) => {
        const account = await this.lockAccount_(account_id, context);
        const entries: LedgerEntryInput[] = [
          { type: "hold_release", amount, hold_id, reference_type: "order", reference_id: order_id },
          { type: "debit", amount, description: "Order payment", reference_type: "order", reference_id: order_id },
        ];
        const result = await this.ledgerOnce_(account, entries, `${ledger_key}:consume`, context);
        return { receipt_id: result.receipt_id! };
      },
      reverse: (input) => this.reverseReceipt_(input, context),
    };
  }

  /** Replays or commits the entries under one receipt. Must run after the account lock. */
  @InjectTransactionManager()
  protected async ledgerOnce_(
    account: Account,
    entries: LedgerEntryInput[],
    ledgerKey: string,
    @MedusaContext() context: Ctx = {},
  ) {
    const receipt = {
      id: receiptIdFor(ledgerKey),
      request_hash: ledgerRequestHash({ account_id: account.id, currency_code: account.currency_code, entries }),
    };
    return (await this.replay_(account, receipt, context)) ?? this.commit_(account, entries, receipt, context);
  }

  // -------------------------------------------------------------- compensation

  /** Undoes exactly the entries of one receipt. Replaying a compensation is a no-op. */
  @InjectManager()
  async reverseReceipt(input: { account_id: string; receipt_id: string }, @MedusaContext() context: Ctx = {}) {
    return this.reverseReceipt_(input, context);
  }

  @InjectTransactionManager()
  protected async reverseReceipt_(
    input: { account_id: string; receipt_id: string },
    @MedusaContext() context: Ctx = {},
  ) {
    const locked = await this.lockAccountRow_(input.account_id, context);
    // Read after the lock wait so a committed compensation is visible.
    const receipt = await this.findReceipt_(input.receipt_id, context);
    if (!receipt) return;
    if (receipt.account_id !== input.account_id) conflict("Credit ledger compensation does not match the original request");
    if (receipt.compensated_at) return;
    if (!locked) throw new MedusaError(MedusaError.Types.NOT_FOUND, `Company credit account ${input.account_id} was not found`);
    const account = (await this.retrieveCompanyCreditAccount(input.account_id, {}, context)) as Account;
    const entries = await this.listCompanyCreditTransactions(
      { id: receipt.transaction_ids, account_id: account.id },
      { take: null },
      context,
    );
    if (entries.length !== receipt.transaction_ids.length) conflict("Credit ledger compensation requires reconciliation");
    // A hold that was later released or consumed cannot be silently erased.
    const holdIds = entries.filter((entry: any) => entry.type === "hold").map((entry: any) => entry.id);
    if (holdIds.length) {
      const dependants = await this.listCompanyCreditTransactions({ hold_id: holdIds }, { take: 1 }, context);
      if (dependants.length) conflict("Credit hold was already settled; compensation requires reconciliation");
    }
    const reversed = entries.map((entry: any) => ({ type: entry.type, amount: toNumber(entry.amount) }));
    const delta = reversed.reduce(
      (sum, entry) => MathBN.add(sum, MathBN.mult(entry.amount, entry.type === "credit" || entry.type === "hold_release" ? 1 : -1)),
      MathBN.convert(0),
    );
    const balance = MathBN.sub(account.balance as any, delta);
    if (MathBN.lt(balance, 0)) conflict("Credit reversal requires reconciliation");
    await this.deleteCompanyCreditTransactions(entries.map((entry: any) => entry.id), context);
    await this.updateCompanyCreditAccounts({ id: account.id, balance: balance.toNumber() }, context);
    await this.updateCompanyCreditLedgerReceipts({ id: receipt.id, compensated_at: new Date() }, context);
  }

  // ------------------------------------------------------------------ internals

  @InjectTransactionManager()
  protected async lockAccountRow_(accountId: string, @MedusaContext() context: Ctx = {}) {
    const rows = await context.transactionManager!.execute<{ id: string }[]>(
      "select id from company_credit_account where id = ? and deleted_at is null for update",
      [accountId],
    );
    return rows.length > 0;
  }

  @InjectTransactionManager()
  protected async lockAccount_(accountId: string, @MedusaContext() context: Ctx = {}): Promise<Account> {
    if (!(await this.lockAccountRow_(accountId, context)))
      throw new MedusaError(MedusaError.Types.NOT_FOUND, `Company credit account ${accountId} was not found`);
    return (await this.retrieveCompanyCreditAccount(accountId, { options: { refresh: true } } as any, context)) as Account;
  }

  @InjectTransactionManager()
  protected async findReceipt_(id: string, @MedusaContext() context: Ctx = {}) {
    const [receipt] = await this.listCompanyCreditLedgerReceipts({ id }, { take: 1, options: { refresh: true } } as any, context);
    return receipt as
      | { id: string; account_id: string; request_hash: string; transaction_ids: string[]; compensated_at: Date | null }
      | undefined;
  }

  /** Must run after the account lock. */
  @InjectTransactionManager()
  protected async replay_(account: Account, request: Receipt, @MedusaContext() context: Ctx = {}) {
    const receipt = await this.findReceipt_(request.id, context);
    if (!receipt) return undefined;
    if (receipt.account_id !== account.id || receipt.request_hash !== request.request_hash)
      conflict("Credit ledger replay does not match the original request");
    if (receipt.compensated_at) conflict("Credit ledger request was already compensated");
    const rows = await this.listCompanyCreditTransactions(
      { id: receipt.transaction_ids, account_id: account.id },
      { take: null },
      context,
    );
    const byId = new Map(rows.map((row: any) => [row.id, row]));
    const transactions = receipt.transaction_ids.map((id) => byId.get(id) ?? conflict("Credit ledger replay requires reconciliation"));
    return { transactions, balance: toNumber(account.balance as any), receipt_id: receipt.id, replayed: true } as LedgerResult;
  }

  /** Must run after the account lock. */
  @InjectTransactionManager()
  protected async commit_(
    account: Account,
    entries: LedgerEntryInput[],
    receipt: Receipt | undefined,
    @MedusaContext() context: Ctx = {},
  ): Promise<LedgerResult> {
    assertLedgerEntries(entries);
    for (const entry of entries) {
      if (entry.type === "hold" && (entry.hold_id || entry.reference_type !== "cart" || !entry.reference_id))
        conflict("A credit hold must reference one cart");
      if (entry.type === "hold_release" && !entry.hold_id) conflict("A hold release must name the exact hold");
    }
    const releases = new Map<string, number>();
    for (const entry of entries)
      if (entry.type === "hold_release")
        releases.set(entry.hold_id!, MathBN.add(releases.get(entry.hold_id!) ?? 0, entry.amount).toNumber());
    if (releases.size) {
      const remaining = await this.holdRemaining_(account.id, [...releases.keys()], context);
      for (const [holdId, amount] of releases)
        if (MathBN.gt(amount, remaining.get(holdId) ?? 0)) conflict("The credit hold changed or was already settled");
    }
    const balance = applyLedgerEntries(account.balance as any, entries);
    const transactions: any[] = await this.createCompanyCreditTransactions(
      entries.map((entry) => ({
        type: entry.type,
        amount: entry.amount,
        description: entry.description ?? null,
        reference_type: entry.reference_type ?? null,
        reference_id: entry.reference_id ?? null,
        hold_id: entry.hold_id ?? null,
        created_by: entry.created_by ?? null,
        account_id: account.id,
      })) as any[],
      context,
    );
    await this.updateCompanyCreditAccounts({ id: account.id, balance }, context);
    if (receipt)
      await this.createCompanyCreditLedgerReceipts(
        { ...receipt, account_id: account.id, transaction_ids: transactions.map((row) => row.id) },
        context,
      );
    return { transactions: transactions as any, balance, receipt_id: receipt?.id, replayed: false };
  }

  @InjectTransactionManager()
  protected async holdRemaining_(accountId: string, holdIds: string[], @MedusaContext() context: Ctx = {}) {
    const [holds, releases] = await Promise.all([
      this.listCompanyCreditTransactions({ id: holdIds, account_id: accountId, type: "hold" }, { take: null }, context),
      this.listCompanyCreditTransactions(
        { hold_id: holdIds, account_id: accountId, type: "hold_release" },
        { take: null },
        context,
      ),
    ]);
    return activeHolds([...holds, ...releases] as any);
  }
}

export default CompanyCreditModuleService;
