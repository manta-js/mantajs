import { randomUUID } from "node:crypto";
import {
  AbstractPaymentProvider,
  MedusaError,
  PaymentSessionStatus,
  PaymentActions,
} from "@medusajs/framework/utils";
import type {
  InitiatePaymentInput,
  InitiatePaymentOutput,
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  CancelPaymentInput,
  CancelPaymentOutput,
  ProviderWebhookPayload,
  WebhookActionResult,
} from "@medusajs/framework/types";
type Options = { instructions: string; context_secret?: string };
import { BigNumber } from "@medusajs/framework/utils";
import { verifyBankContext, type BankContext } from "../../lib/signed-context";
type BankData = {
  id: string;
  session_id?: string;
  reference: string;
  instructions: string;
  awaiting_receipt: boolean;
  canceled?: boolean;
  bank_context?: BankContext;
};
function stored(data: Record<string, unknown> | undefined): BankData {
  return {
    id: String(data?.id ?? ""),
    ...(typeof data?.session_id === "string"
      ? { session_id: data.session_id }
      : {}),
    reference: String(data?.reference ?? ""),
    instructions: String(data?.instructions ?? ""),
    awaiting_receipt: true,
    ...(data?.canceled === true ? { canceled: true } : {}),
    ...(data?.bank_context
      ? { bank_context: data.bank_context as BankContext }
      : {}),
  };
}
export default class BankTransferProvider extends AbstractPaymentProvider<Options> {
  static identifier = "bank-transfer";
  static validateOptions(options: Record<string, unknown>) {
    if (
      typeof options.instructions !== "string" ||
      !options.instructions.trim() ||
      options.instructions.length > 2000
    )
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Bank transfer requires receiving-account instructions (up to 2000 characters)",
      );
    if (
      options.context_secret !== undefined &&
      (typeof options.context_secret !== "string" ||
        options.context_secret.length < 32)
    )
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Bank context signing secret must contain at least 32 characters",
      );
  }
  constructor(container: Record<string, unknown>, options: Options) {
    super(container, options);
    BankTransferProvider.validateOptions(options);
  }
  async initiatePayment(
    input: InitiatePaymentInput,
  ): Promise<InitiatePaymentOutput> {
    const sessionId = input.data?.session_id;
    if (typeof sessionId !== "string" || !sessionId)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Native payment session_id is required",
      );
    let instructions = this.config.instructions;
    let bankContext: BankContext | undefined;
    if (input.data?.bank_context !== undefined) {
      const c = verifyBankContext(
        input.data.bank_context,
        this.config.context_secret ?? "",
      );
      if (
        c.amount !== new BigNumber(input.amount).numeric.toString() ||
        c.currency_code !== input.currency_code.toLowerCase()
      )
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Bank context amount or currency changed",
        );
      instructions = c.instructions || this.config.instructions;
      bankContext = c;
    }
    const id = randomUUID();
    return {
      id,
      status: PaymentSessionStatus.PENDING,
      data: {
        id,
        session_id: sessionId,
        reference: `BANK-${sessionId}`,
        instructions,
        awaiting_receipt: true,
        canceled: false,
        ...(bankContext ? { bank_context: bankContext } : {}),
      },
    };
  }
  async authorizePayment(
    input: AuthorizePaymentInput,
  ): Promise<AuthorizePaymentOutput> {
    return {
      data: stored(input.data),
      status: PaymentSessionStatus.PENDING_AUTHORIZATION,
    };
  }
  async getPaymentStatus(
    input: GetPaymentStatusInput,
  ): Promise<GetPaymentStatusOutput> {
    return {
      status: input.data?.canceled
        ? PaymentSessionStatus.CANCELED
        : PaymentSessionStatus.PENDING_AUTHORIZATION,
    };
  }
  async retrievePayment(
    input: RetrievePaymentInput,
  ): Promise<RetrievePaymentOutput> {
    return { data: stored(input.data) };
  }
  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    if (
      typeof input.data?.session_id !== "string" ||
      !input.data.session_id ||
      typeof input.data?.id !== "string" ||
      !input.data.id
    )
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Updating bank payment requires persisted session data; recreate the bank payment session",
      );
    let instructions = this.config.instructions;
    let bankContext: BankContext | undefined;
    if (input.data.bank_context !== undefined) {
      bankContext = verifyBankContext(
        input.data.bank_context,
        this.config.context_secret ?? "",
      );
      if (
        bankContext.amount !== new BigNumber(input.amount).numeric.toString() ||
        bankContext.currency_code !== input.currency_code.toLowerCase()
      )
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Bank context amount or currency changed",
        );
      instructions = bankContext.instructions || this.config.instructions;
    }
    return {
      data: {
        id: input.data.id,
        session_id: input.data.session_id,
        reference: `BANK-${input.data.session_id}`,
        instructions,
        awaiting_receipt: true,
        canceled: false,
        ...(bankContext ? { bank_context: bankContext } : {}),
      },
    };
  }
  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return { data: { ...stored(input.data), canceled: true } };
  }
  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    return { data: { ...stored(input.data), canceled: true } };
  }
  async capturePayment(
    _input: CapturePaymentInput,
  ): Promise<CapturePaymentOutput> {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Record actually received bank funds through the merchant receipt API; initiating a transfer does not capture money",
    );
  }
  async refundPayment(
    _input: RefundPaymentInput,
  ): Promise<RefundPaymentOutput> {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Refund the bank transfer externally, then record the corresponding native financial correction",
    );
  }
  async getWebhookActionAndData(
    _payload: ProviderWebhookPayload["payload"],
  ): Promise<WebhookActionResult> {
    return { action: PaymentActions.NOT_SUPPORTED };
  }
}
