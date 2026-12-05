import type { MedusaContainer } from "@medusajs/framework/types";
import {
  MedusaError,
  Modules,
  ContainerRegistrationKeys,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { requireCompany } from "@mantajs/core/workflows";
import { paymentService } from "./policy";
import { getOrderSchedule, validateOrderCompany } from "./order-schedule";

const commercialSchema = z.object({
  acceptance: z.enum(["customer", "merchant", "funds"]).default("customer"),
  release: z.enum(["accepted", "funds"]).default("funds"),
});
export const bankSettingsSchema = commercialSchema
  .extend({
    enabled: z.boolean().default(true),
    instructions: z.string().trim().max(2000).default(""),
    proof_required: z.boolean().default(false),
  })
  .strict();
export type BankSettings = z.infer<typeof bankSettingsSchema>;
export const isBankProvider = (id: string) =>
  id.startsWith("pp_bank-transfer_");
const installed = (scope: MedusaContainer) =>
  scope.hasRegistration("bank_transfer");
async function bank(scope: MedusaContainer) {
  if (!installed(scope))
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Install Bank Transfer to use bank payment features",
    );
  return import("@b2b/bank-transfer/lib/bank-transfer");
}
async function commercialSettings(scope: MedusaContainer) {
  const [row] = await paymentService(scope).listBankTransferSettings({
    scope: "shop",
  });
  const value = (row?.settings ?? {}) as Record<string, unknown>;
  return commercialSchema.parse({
    acceptance: value.acceptance,
    release: value.release,
  });
}
export async function getBankSettings(
  scope: MedusaContainer,
): Promise<BankSettings> {
  const policy = await commercialSettings(scope);
  const base = installed(scope)
    ? await (await bank(scope)).getBankSettings(scope)
    : { enabled: false, instructions: "", proof_required: false };
  return { ...base, ...policy };
}
export async function saveBankSettings(
  scope: MedusaContainer,
  input: unknown,
  actorId: string,
) {
  const settings = bankSettingsSchema.parse(input);
  const generic = await bank(scope);
  return scope
    .resolve(Modules.LOCKING)
    .execute("company-bank-transfer-policy", async () => {
      await generic.saveBankSettings(
        scope,
        {
          enabled: settings.enabled,
          instructions: settings.instructions,
          proof_required: settings.proof_required,
        },
        actorId,
      );
      const [row] = await paymentService(scope).listBankTransferSettings({
        scope: "shop",
      });
      const values = {
        settings: {
          acceptance: settings.acceptance,
          release: settings.release,
        },
        changed_by: actorId,
      };
      if (row)
        await paymentService(scope).updateBankTransferSettings({
          id: row.id,
          ...values,
        });
      else
        await paymentService(scope).createBankTransferSettings({
          scope: "shop",
          ...values,
        });
      return settings;
    });
}
export async function validateBankOrderCompany(
  scope: MedusaContainer,
  companyId: string,
  orderId: string,
  customerId?: string,
) {
  if (customerId) await requireCompany(scope, companyId, customerId);
  const { data } = await scope
    .resolve<any>(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order",
      filters: { id: orderId },
      fields: ["id", "customer_id", "metadata", "is_draft_order", "status"],
    });
  const native = data[0];
  if (
    native?.is_draft_order &&
    native.metadata?.b2b_proposition &&
    native.metadata?.b2b_context?.company_id === companyId
  )
    return native;
  await validateOrderCompany(scope, companyId, orderId, customerId);
  return native;
}
export async function uploadBankProof(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    customer_id: string;
    filename: string;
    content_base64: string;
  },
) {
  await validateBankOrderCompany(
    scope,
    input.company_id,
    input.order_id,
    input.customer_id,
  );
  return (await bank(scope)).uploadBankProof(scope, {
    resource_type: "order",
    resource_id: input.order_id,
    customer_id: input.customer_id,
    filename: input.filename,
    content_base64: input.content_base64,
  });
}
export async function listBankTransferProofs(
  scope: MedusaContainer,
  orderId: string,
) {
  return installed(scope)
    ? (await bank(scope)).listBankTransferProofs(scope, orderId)
    : [];
}
export async function getBankProof(scope: MedusaContainer, orderId: string) {
  return installed(scope)
    ? (await bank(scope)).getBankProof(scope, orderId)
    : null;
}
export async function downloadBankProof(
  scope: MedusaContainer,
  orderId: string,
  proofId: string,
) {
  return (await bank(scope)).downloadBankProof(scope, orderId, proofId);
}
export async function prepareBankSubmission(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    customer_id: string;
    providers: string[];
    term_release?: "paid" | "commitment";
  },
) {
  if (!input.providers.some(isBankProvider)) return null;
  await validateBankOrderCompany(
    scope,
    input.company_id,
    input.order_id,
    input.customer_id,
  );
  const settings = await getBankSettings(scope);
  return (await bank(scope)).prepareBankSubmission(scope, {
    order_id: input.order_id,
    customer_id: input.customer_id,
    providers: input.providers,
    policy: {
      acceptance: settings.acceptance,
      release: settings.release,
      ...(input.term_release ? { term_release: input.term_release } : {}),
    },
  });
}
export async function completeBankSubmission(
  scope: MedusaContainer,
  orderId: string,
) {
  return installed(scope)
    ? (await bank(scope)).completeBankSubmission(scope, orderId)
    : null;
}
export async function removeBankSubmission(
  scope: MedusaContainer,
  orderId: string,
) {
  if (installed(scope))
    await (await bank(scope)).removeBankSubmission(scope, orderId);
}
async function enforceCompanyTerms(
  scope: MedusaContainer,
  orderId: string,
  state: any,
) {
  if (!state) return null;
  const [schedule] = await paymentService(scope).listOrderPaymentSchedules({
    order_id: orderId,
  });
  if (!schedule) return state;
  const view = await getOrderSchedule(scope, orderId);
  const canceled = view.schedule.status === "canceled";
  const paid = view.totals.remaining <= 0;
  const accepted =
    !canceled &&
    state.accepted &&
    (state.settings.acceptance !== "funds" || paid);
  const preparation_allowed =
    accepted &&
    state.preparation_allowed &&
    (state.settings.release !== "funds" || paid) &&
    ((view.schedule.snapshot as any).release !== "paid" || paid);
  return {
    ...state,
    accepted,
    preparation_allowed,
    message: canceled
      ? "Order canceled"
      : !accepted && state.settings.acceptance === "funds"
        ? "Order awaiting funds"
        : accepted && !preparation_allowed
          ? "Order confirmed — preparation after funds are received"
          : state.message,
  };
}
export async function getBankTransferState(
  scope: MedusaContainer,
  orderId: string,
) {
  return installed(scope)
    ? enforceCompanyTerms(
        scope,
        orderId,
        await (await bank(scope)).getBankTransferState(scope, orderId),
      )
    : null;
}
export async function reviewBankTransfer(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    actor_id: string;
    action: "approve" | "reject";
    reason?: string;
  },
) {
  await validateOrderCompany(scope, input.company_id, input.order_id);
  await (
    await bank(scope)
  ).reviewBankTransfer(scope, {
    order_id: input.order_id,
    actor_id: input.actor_id,
    action: input.action,
    reason: input.reason,
  });
  return getBankTransferState(scope, input.order_id);
}
export type BankTransferProjection = {
  state: any;
  settings: BankSettings;
  proofs: any[];
};
export async function getBankTransferProjections(
  scope: MedusaContainer,
  orderIds: string[],
) {
  const result = new Map<string, BankTransferProjection>();
  if (!orderIds.length) return result;
  if (!installed(scope)) {
    const settings = await getBankSettings(scope);
    for (const id of orderIds)
      result.set(id, { state: null, settings, proofs: [] });
    return result;
  }
  const [generic, policy] = await Promise.all([
    (await bank(scope)).getBankTransferProjections(scope, orderIds),
    commercialSettings(scope),
  ]);
  await Promise.all(
    [...generic].map(async ([id, projection]) => {
      const state = await enforceCompanyTerms(scope, id, projection.state);
      result.set(id, {
        state,
        settings: state?.settings ?? { ...projection.settings, ...policy },
        proofs: projection.proofs,
      });
    }),
  );
  return result;
}
export async function bankPaymentData(
  scope: MedusaContainer,
  input: { resource_id: string; amount: number; currency_code: string },
  buyerData: Record<string, unknown>,
) {
  await bank(scope);
  const state = await getBankTransferState(scope, input.resource_id);
  const settings = state?.settings ?? (await getBankSettings(scope));
  const { bankProviderData } = await import(
    "@b2b/bank-transfer/lib/provider-data"
  );
  return bankProviderData(
    scope,
    {
      ...input,
      settings: {
        enabled: settings.enabled,
        instructions: settings.instructions,
        proof_required: settings.proof_required,
      },
    },
    buyerData,
  );
}
