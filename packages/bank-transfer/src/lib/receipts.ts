import type { MedusaContainer } from "@medusajs/framework/types";
import {
  Modules,
  MedusaError,
  ContainerRegistrationKeys,
} from "@medusajs/framework/utils";
import {
  createOrderPaymentCollectionWorkflow,
  markPaymentCollectionAsPaid,
} from "@medusajs/medusa/core-flows";
import {
  bankService,
  ensurePersonalOrderSubmission,
  getPersonalResource,
  getBankTransferState,
} from "./bank-transfer";
import { minor, major } from "./money";
export async function recordBankReceipt(
  scope: MedusaContainer,
  input: {
    order_id: string;
    actor_id: string;
    amount: number | string;
    reference: string;
    idempotency_key: string;
  },
) {
  await getPersonalResource(scope, "order", input.order_id);
  await ensurePersonalOrderSubmission(scope, input.order_id);
  return scope
    .resolve(Modules.LOCKING)
    .execute(`bank-transfer-resource:${input.order_id}`, async () => {
      const order = await getPersonalResource(scope, "order", input.order_id);
      if (order.is_draft_order || order.status === "canceled")
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Receive funds only for an active non-draft order",
        );
      const state = await getBankTransferState(scope, input.order_id);
      if (!state?.committed)
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "This order has no bank transfer commitment",
        );
      const service = bankService(scope),
        key = `${input.order_id}:${input.idempotency_key}`,
        amountMinor = minor(input.amount, order.currency_code);
      let [receipt] = await service.listBankTransferReceipts({
        request_key: key,
      });
      if (
        receipt &&
        (minor(receipt.amount, order.currency_code) !== amountMinor ||
          receipt.reference !== input.reference ||
          receipt.order_id !== input.order_id)
      )
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Receipt idempotency key was reused for different funds",
        );
      if (receipt?.status === "recorded")
        return { receipt, bank_transfer: state };
      let alreadyCaptured = 0n;
      if (receipt?.payment_collection_id) {
        const { data } = await scope
          .resolve<any>(ContainerRegistrationKeys.QUERY)
          .graph({
            entity: "payment_collection",
            fields: ["id", "payments.captures.*"],
            filters: { id: receipt.payment_collection_id },
          });
        const seen = new Set<string>();
        for (const payment of data[0]?.payments ?? [])
          for (const capture of payment.captures ?? []) {
            if (!seen.has(capture.id)) {
              seen.add(capture.id);
              alreadyCaptured += minor(
                capture.amount,
                order.currency_code,
                true,
              );
            }
          }
      }
      const outstanding =
        amountMinor > alreadyCaptured ? amountMinor - alreadyCaptured : 0n;
      if (
        amountMinor <= 0n ||
        outstanding > minor(state.totals.remaining, order.currency_code)
      )
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Receipt exceeds the remaining order amount",
        );
      if (!receipt)
        receipt = await service.createBankTransferReceipts({
          order_id: input.order_id,
          request_key: key,
          amount: major(amountMinor, order.currency_code),
          currency_code: order.currency_code,
          reference: input.reference,
          recorded_by: input.actor_id,
          status: "pending",
        });
      if (!receipt.payment_collection_id) {
        const { result } = await createOrderPaymentCollectionWorkflow(
          scope,
        ).run({
          input: {
            order_id: input.order_id,
            amount: major(amountMinor, order.currency_code),
          },
          context: { transactionId: `${receipt.id}-collection` },
        });
        receipt = await service.updateBankTransferReceipts({
          id: receipt.id,
          payment_collection_id: result[0].id,
        });
      }
      const { data } = await scope
        .resolve<any>(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "payment_collection",
          fields: ["id", "status", "payments.id", "payments.captures.*"],
          filters: { id: receipt.payment_collection_id },
        });
      if (data[0]?.status === "not_paid")
        await markPaymentCollectionAsPaid(scope).run({
          input: {
            order_id: input.order_id,
            payment_collection_id: receipt.payment_collection_id!,
            captured_by: input.actor_id,
          },
          context: { transactionId: `${receipt.id}-receipt` },
        });
      const { data: paid } = await scope
        .resolve<any>(ContainerRegistrationKeys.QUERY)
        .graph({
          entity: "payment_collection",
          fields: ["id", "payments.id", "payments.captures.*"],
          filters: { id: receipt.payment_collection_id },
        });
      const captures = (paid[0]?.payments ?? []).flatMap(
        (p: any) => p.captures ?? [],
      );
      if (
        captures.reduce(
          (n: bigint, c: any) => n + minor(c.amount, order.currency_code, true),
          0n,
        ) !== amountMinor
      )
        throw new MedusaError(
          MedusaError.Types.UNEXPECTED_STATE,
          "Native bank receipt capture is incomplete",
        );
      const afterCapture = await getBankTransferState(scope, input.order_id);
      if (
        afterCapture &&
        minor(afterCapture.totals.remaining, order.currency_code) === 0n
      )
        await retireAwaitingCollections(scope, input.order_id);
      receipt = await service.updateBankTransferReceipts({
        id: receipt.id,
        payment_id: paid[0].payments[0].id,
        status: "recorded",
      });
      return {
        receipt,
        bank_transfer: await getBankTransferState(scope, input.order_id),
      };
    });
}

async function retireAwaitingCollections(
  scope: MedusaContainer,
  orderId: string,
) {
  const receipts = await bankService(scope).listBankTransferReceipts(
    { order_id: orderId },
    { take: null },
  );
  const managed = new Set(
    receipts.map((r) => r.payment_collection_id).filter(Boolean),
  );
  const { data } = await scope
    .resolve<any>(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order",
      fields: [
        "id",
        "payment_collections.id",
        "payment_collections.status",
        "payment_collections.captured_amount",
        "payment_collections.payment_sessions.id",
        "payment_collections.payment_sessions.provider_id",
        "payment_collections.payments.id",
        "payment_collections.payments.captured_at",
        "payment_collections.payments.captures.*",
      ],
      filters: { id: orderId },
    });
  const payments = scope.resolve(Modules.PAYMENT);
  for (const collection of data[0]?.payment_collections ?? []) {
    if (
      collection.status === "canceled" ||
      Number(collection.captured_amount ?? 0) > 0 ||
      collection.payments?.some((p: any) => p.captured_at || p.captures?.length)
    )
      continue;
    const bank = collection.payment_sessions?.some((session: any) =>
      session.provider_id.startsWith("pp_bank-transfer_"),
    );
    if (!bank && !managed.has(collection.id)) continue;
    for (const payment of collection.payments ?? [])
      await payments.cancelPayment(payment.id);
    for (const session of collection.payment_sessions ?? [])
      await payments.deletePaymentSession(session.id);
    await payments.updatePaymentCollections(collection.id, {
      status: "canceled" as any,
    });
  }
}
