import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { z } from "@medusajs/framework/zod";
import { requireCompany, requireCart } from "@mantajs/core/workflows";
import { reconcileOrderSchedule } from "./order-schedule";
import { parseInput } from "./schedule";
import {
  bankSettingsSchema,
  validateBankOrderCompany,
  getBankSettings,
  saveBankSettings,
  uploadBankProof,
  listBankTransferProofs,
  downloadBankProof,
  getBankTransferState,
  reviewBankTransfer,
} from "./bank-transfer";
import { paymentService } from "./policy";
const proofBodySchema = z
  .object({
    filename: z.string().min(1).max(180),
    content_base64: z
      .string()
      .min(1)
      .max(Math.ceil((5 * 1024 * 1024) / 3) * 4),
  })
  .strict();
const actor = (req: MedusaRequest) =>
  (req as any).auth_context?.actor_id as string;
export async function adminSettings(req: MedusaRequest, res: MedusaResponse) {
  return res.json({ bank_transfer_settings: await getBankSettings(req.scope) });
}
export async function updateSettings(req: MedusaRequest, res: MedusaResponse) {
  return res.json({
    bank_transfer_settings: await saveBankSettings(
      req.scope,
      parseInput(bankSettingsSchema, req.body),
      actor(req),
    ),
  });
}
export async function storeSettings(req: MedusaRequest, res: MedusaResponse) {
  await requireCompany(req.scope, req.params.company_id, actor(req));
  return adminSettings(req, res);
}
async function scopeOrder(req: MedusaRequest, store: boolean) {
  await validateBankOrderCompany(
    req.scope,
    req.params.company_id,
    req.params.order_id,
    store ? actor(req) : undefined,
  );
}
async function read(req: MedusaRequest, res: MedusaResponse, store: boolean) {
  await scopeOrder(req, store);
  const [schedule] = await paymentService(req.scope).listOrderPaymentSchedules({
    order_id: req.params.order_id,
  });
  if (schedule) await reconcileOrderSchedule(req.scope, req.params.order_id);
  return res.json({
    proofs: await listBankTransferProofs(req.scope, req.params.order_id),
    bank_transfer: await getBankTransferState(req.scope, req.params.order_id),
  });
}
export const storeProofs = (req: MedusaRequest, res: MedusaResponse) =>
  read(req, res, true);
export const adminProofs = (req: MedusaRequest, res: MedusaResponse) =>
  read(req, res, false);
export async function storeUpload(req: MedusaRequest, res: MedusaResponse) {
  const input = parseInput(proofBodySchema, req.body);
  const proof = await uploadBankProof(req.scope, {
    company_id: req.params.company_id,
    order_id: req.params.order_id,
    customer_id: actor(req),
    ...input,
  });
  return res.status(201).json({ proof });
}
async function download(
  req: MedusaRequest,
  res: MedusaResponse,
  store: boolean,
) {
  await scopeOrder(req, store);
  const proof = await downloadBankProof(
    req.scope,
    req.params.order_id,
    req.params.proof_id,
  );
  res.setHeader("Content-Type", proof.mime_type);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename*=UTF-8''${encodeURIComponent(proof.filename)}`,
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.send(proof.bytes);
}
export const storeDownload = (req: MedusaRequest, res: MedusaResponse) =>
  download(req, res, true);
export const adminDownload = (req: MedusaRequest, res: MedusaResponse) =>
  download(req, res, false);
export async function adminReview(req: MedusaRequest, res: MedusaResponse) {
  const input = parseInput(
    z
      .object({
        action: z.enum(["approve", "reject"]),
        reason: z.string().trim().max(1000).optional(),
      })
      .strict(),
    req.body,
  );
  return res.json({
    bank_transfer: await reviewBankTransfer(req.scope, {
      company_id: req.params.company_id,
      order_id: req.params.order_id,
      actor_id: actor(req),
      ...input,
    }),
  });
}

export async function storeCartProofs(req: MedusaRequest, res: MedusaResponse) {
  await requireCart(
    req.scope,
    req.params.company_id,
    req.params.cart_id,
    actor(req),
  );
  const { listResourceProofs } = await import(
    "@b2b/bank-transfer/lib/bank-transfer"
  );
  return res.json({
    proofs: await listResourceProofs(req.scope, "cart", req.params.cart_id),
    bank_transfer_settings: await getBankSettings(req.scope),
  });
}
export async function storeCartUpload(req: MedusaRequest, res: MedusaResponse) {
  await requireCart(
    req.scope,
    req.params.company_id,
    req.params.cart_id,
    actor(req),
  );
  const input = parseInput(proofBodySchema, req.body);
  const generic = await import("@b2b/bank-transfer/lib/bank-transfer");
  return res.status(201).json({
    proof: await generic.uploadBankProof(req.scope, {
      resource_type: "cart",
      resource_id: req.params.cart_id,
      customer_id: actor(req),
      ...input,
    }),
  });
}
export async function storeCartDownload(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  await requireCart(
    req.scope,
    req.params.company_id,
    req.params.cart_id,
    actor(req),
  );
  const { downloadBankProof } = await import(
    "@b2b/bank-transfer/lib/bank-transfer"
  );
  const proof = await downloadBankProof(
    req.scope,
    req.params.cart_id,
    req.params.proof_id,
  );
  res.setHeader("Content-Type", proof.mime_type);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename*=UTF-8''${encodeURIComponent(proof.filename)}`,
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.send(proof.bytes);
}
