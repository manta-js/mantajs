import { createHash } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  MedusaError,
  Modules,
  ContainerRegistrationKeys,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import type BankTransferService from "../modules/bank-transfer/service";
import { minor, major } from "./money";

export const bankSettingsSchema = z
  .object({
    enabled: z.boolean().default(true),
    instructions: z.string().trim().max(2000).default(""),
    proof_required: z.boolean().default(false),
  })
  .strict();
export type BankSettings = z.infer<typeof bankSettingsSchema>;
export const bankPolicySchema = z
  .object({
    acceptance: z.enum(["customer", "merchant", "funds"]).default("customer"),
    release: z.enum(["accepted", "funds"]).default("funds"),
    term_release: z.enum(["paid", "commitment"]).optional(),
  })
  .strict();
export type BankPolicy = z.infer<typeof bankPolicySchema>;
export const bankSnapshotSchema = bankSettingsSchema
  .extend(bankPolicySchema.shape)
  .extend({ reference: z.string().max(200).optional() });
export type BankSnapshot = z.infer<typeof bankSnapshotSchema>;
export const isBankProvider = (id: string) =>
  id.startsWith("pp_bank-transfer_");
const invalid = (message: string): never => {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
};
const denied = (message: string): never => {
  throw new MedusaError(MedusaError.Types.NOT_ALLOWED, message);
};
const lock = <T>(scope: MedusaContainer, id: string, fn: () => Promise<T>) =>
  scope.resolve(Modules.LOCKING).execute(`bank-transfer-resource:${id}`, fn);
export const bankService = (scope: MedusaContainer) =>
  scope.resolve<BankTransferService>("bank_transfer");
const svc = bankService;
const publicProof = (p: any) =>
  p
    ? {
        id: p.id,
        filename: p.filename,
        mime_type: p.mime_type,
        size: p.size,
        created_at: p.created_at,
      }
    : null;
const orderFields = [
  "id",
  "display_id",
  "customer_id",
  "metadata",
  "is_draft_order",
  "status",
  "currency_code",
  "total",
  "tax_total",
  "shipping_total",
  "items.*",
  "shipping_methods.*",
  "shipping_address.*",
  "billing_address.*",
  "payment_collections.payments.captures.*",
  "payment_collections.payments.refunds.*",
];
export async function nativeOrder(scope: MedusaContainer, id: string) {
  const { data } = await scope
    .resolve<any>(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order",
      fields: orderFields,
      filters: { id },
    });
  if (!data[0]) invalid("Order not found");
  return data[0];
}
async function submission(scope: MedusaContainer, orderId: string) {
  return (
    await svc(scope).listBankTransferSubmissions({ order_id: orderId })
  )[0];
}
export async function latestProof(
  scope: MedusaContainer,
  orderId: string,
  customerId?: string,
) {
  return (
    await svc(scope).listBankTransferProofs(
      {
        resource_type: "order",
        resource_id: orderId,
        ...(customerId ? { customer_id: customerId } : {}),
      },
      {
        select: [
          "id",
          "filename",
          "mime_type",
          "size",
          "created_at",
          "commercial_digest",
        ],
        order: { created_at: "DESC" },
        take: 1,
      },
    )
  )[0];
}
export async function getBankSettings(
  scope: MedusaContainer,
): Promise<BankSettings> {
  const [row] = await svc(scope).listBankTransferSettings({ scope: "shop" });
  return bankSettingsSchema.parse(row?.settings ?? {});
}
export async function saveBankSettings(
  scope: MedusaContainer,
  input: unknown,
  actorId: string,
) {
  const settings = bankSettingsSchema.parse(input);
  return scope
    .resolve(Modules.LOCKING)
    .execute("bank-transfer-settings", async () => {
      const [row] = await svc(scope).listBankTransferSettings({
        scope: "shop",
      });
      if (row)
        await svc(scope).updateBankTransferSettings({
          id: row.id,
          settings,
          changed_by: actorId,
        });
      else
        await svc(scope).createBankTransferSettings({
          scope: "shop",
          settings,
          changed_by: actorId,
        });
      return settings;
    });
}
export function commercialDigest(order: any) {
  const address = (v: any) =>
    v
      ? Object.fromEntries(
          [
            "first_name",
            "last_name",
            "company",
            "address_1",
            "address_2",
            "city",
            "country_code",
            "province",
            "postal_code",
            "phone",
          ].map((k) => [k, v[k] ?? null]),
        )
      : null;
  return createHash("sha256")
    .update(
      JSON.stringify({
        currency: order.currency_code,
        total: Number(order.total),
        items: (order.items ?? [])
          .map((i: any) => ({
            id: i.id,
            variant_id: i.variant_id,
            quantity: Number(i.quantity),
            unit_price: Number(i.unit_price),
          }))
          .sort((a: any, b: any) => a.id.localeCompare(b.id)),
        shipping: (order.shipping_methods ?? [])
          .map((m: any) => ({
            id: m.id,
            shipping_option_id: m.shipping_option_id,
            amount: Number(m.amount),
          }))
          .sort((a: any, b: any) => a.id.localeCompare(b.id)),
        shipping_address: address(order.shipping_address),
        billing_address: address(order.billing_address),
      }),
    )
    .digest("hex");
}
export async function nativeCart(scope: MedusaContainer, id: string) {
  const { data } = await scope
    .resolve<any>(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "cart",
      filters: { id },
      fields: [
        "id",
        "customer_id",
        "metadata",
        "completed_at",
        "currency_code",
        "total",
        "items.*",
        "shipping_methods.*",
        "shipping_address.*",
        "billing_address.*",
        "payment_collection.*",
        "payment_collection.payment_sessions.*",
      ],
    });
  if (!data[0]) invalid("Cart not found");
  return data[0];
}
export async function getPersonalResource(
  scope: MedusaContainer,
  type: "cart" | "order",
  id: string,
  customerId?: string,
) {
  const resource =
    type === "cart"
      ? await nativeCart(scope, id)
      : await nativeOrder(scope, id);
  if (resource.metadata?.b2b_context)
    denied("Use the company-scoped bank transfer API");
  if (customerId && resource.customer_id !== customerId)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Bank resource is not owned by this customer",
    );
  return resource;
}
export async function uploadBankProof(
  scope: MedusaContainer,
  input: {
    resource_type: "cart" | "order";
    resource_id: string;
    customer_id: string;
    filename: string;
    content_base64: string;
  },
) {
  const key =
    input.resource_type === "cart"
      ? input.resource_id
      : `bank-transfer-resource:${input.resource_id}`;
  return scope.resolve(Modules.LOCKING).execute(key, async () => {
    const order =
      input.resource_type === "cart"
        ? await nativeCart(scope, input.resource_id)
        : await nativeOrder(scope, input.resource_id);
    if (order.customer_id !== input.customer_id)
      denied("Only this resource's customer may submit a bank proof");
    if (order.status === "canceled" || order.completed_at)
      denied("Closed resource cannot receive bank proof");
    const existing =
      input.resource_type === "order"
        ? await submission(scope, input.resource_id)
        : null;
    if (existing?.committed && existing.status !== "rejected")
      denied(
        "Bank proof is frozen after commitment; request merchant rejection to replace it",
      );
    const settings = existing
      ? bankSnapshotSchema.parse(existing.settings)
      : await getBankSettings(scope);
    if (!settings.enabled) denied("Bank transfer is disabled");
    const encoded = input.content_base64;
    if (
      !encoded ||
      encoded.length > Math.ceil((5 * 1024 * 1024) / 3) * 4 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)
    )
      invalid("Invalid file encoding or file exceeds 5 MB");
    const bytes = Buffer.from(encoded, "base64");
    if (bytes.length > 5 * 1024 * 1024 || bytes.toString("base64") !== encoded)
      invalid("Invalid file encoding or file exceeds 5 MB");
    let mime: string;
    if (bytes.subarray(0, 5).toString() === "%PDF-") mime = "application/pdf";
    else if (
      bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    )
      mime = "image/png";
    else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
      mime = "image/jpeg";
    else invalid("Bank proof file must be a PDF, PNG or JPEG");
    const filename = input.filename.trim();
    if (
      !filename ||
      filename.length > 180 ||
      /[\x00-\x1f\x7f/\\]/.test(filename)
    )
      invalid("Invalid file name");
    const proof = await svc(scope).createBankTransferProofs({
      resource_type: input.resource_type,
      resource_id: input.resource_id,
      customer_id: input.customer_id,
      filename,
      mime_type: mime!,
      size: bytes.length,
      content_base64: encoded,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      commercial_digest: commercialDigest(order),
    });
    if (existing?.committed)
      await svc(scope).updateBankTransferSubmissions({
        id: existing.id,
        proof_id: proof.id,
        status: "pending",
        reviewed_by: null,
        reviewed_at: null,
        review_reason: null,
        accepted_at: null,
      });
    return publicProof(proof);
  });
}
export async function getBankProof(scope: MedusaContainer, orderId: string) {
  const s = await submission(scope, orderId);
  if (s?.proof_id)
    return publicProof(
      (
        await svc(scope).listBankTransferProofs(
          {
            id: s.proof_id,
            resource_type: "order",
            resource_id: orderId,
          },
          { select: ["id", "filename", "mime_type", "size", "created_at"] },
        )
      )[0],
    );
  return publicProof(await latestProof(scope, orderId));
}
export async function listBankTransferProofs(
  scope: MedusaContainer,
  orderId: string,
) {
  const proof = await getBankProof(scope, orderId);
  return proof ? [proof] : [];
}
export async function downloadBankProof(
  scope: MedusaContainer,
  orderId: string,
  proofId: string,
) {
  const [proof] = await svc(scope).listBankTransferProofs({
    id: proofId,
    resource_id: orderId,
  });
  if (!proof)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Bank proof not found");
  return {
    filename: proof.filename,
    mime_type: proof.mime_type,
    bytes: Buffer.from(proof.content_base64, "base64"),
  };
}
export async function prepareBankSubmission(
  scope: MedusaContainer,
  input: {
    order_id: string;
    customer_id: string;
    providers: string[];
    policy?: Partial<BankPolicy>;
  },
) {
  if (!input.providers.some(isBankProvider)) return null;
  return lock(scope, input.order_id, async () => {
    const current = await submission(scope, input.order_id);
    if (current?.committed) return current;
    const settings = {
      ...(await getBankSettings(scope)),
      ...bankPolicySchema.parse(input.policy ?? {}),
    };
    if (!settings.enabled) denied("Bank transfer is disabled");
    const proof = await latestProof(scope, input.order_id, input.customer_id);
    if (
      proof &&
      proof.commercial_digest !==
        commercialDigest(await nativeOrder(scope, input.order_id))
    )
      invalid(
        "Bank proof no longer matches the reviewed order; upload a new proof",
      );
    if (settings.proof_required && !proof)
      invalid("A bank transfer proof is required before confirming this order");
    const values = {
      customer_id: input.customer_id,
      settings,
      proof_id: proof?.id ?? null,
      status: "pending" as const,
      committed: false,
      accepted_at: null,
    };
    return current
      ? svc(scope).updateBankTransferSubmissions({ id: current.id, ...values })
      : svc(scope).createBankTransferSubmissions({
          order_id: input.order_id,
          ...values,
        });
  });
}
export async function completeBankSubmission(
  scope: MedusaContainer,
  orderId: string,
) {
  return lock(scope, orderId, async () => {
    const s = await submission(scope, orderId);
    if (!s) return null;
    const order = await nativeOrder(scope, orderId);
    if (order.is_draft_order)
      denied("Bank commitment requires a converted order");
    if (s.committed) return s;
    const settings = bankSnapshotSchema.parse(s.settings);
    return svc(scope).updateBankTransferSubmissions({
      id: s.id,
      committed: true,
      accepted_at: settings.acceptance === "customer" ? new Date() : null,
    });
  });
}
export async function removeBankSubmission(
  scope: MedusaContainer,
  orderId: string,
) {
  return lock(scope, orderId, async () => {
    const s = await submission(scope, orderId);
    if (s) await svc(scope).deleteBankTransferSubmissions(s.id);
  });
}
export async function reviewBankTransfer(
  scope: MedusaContainer,
  input: {
    order_id: string;
    actor_id: string;
    action: "approve" | "reject";
    reason?: string;
  },
) {
  return lock(scope, input.order_id, async () => {
    const s = await submission(scope, input.order_id);
    if (!s?.committed)
      denied("Bank transfer review requires a committed order");
    const order = await nativeOrder(scope, input.order_id);
    if (order.status === "canceled")
      denied("Canceled order cannot be approved");
    const settings = bankSnapshotSchema.parse(s.settings);
    if (input.action === "approve" && settings.proof_required && !s.proof_id)
      invalid("Bank proof is required before approval");
    await svc(scope).updateBankTransferSubmissions({
      id: s.id,
      status: input.action === "approve" ? "approved" : "rejected",
      reviewed_by: input.actor_id,
      reviewed_at: new Date(),
      review_reason: input.reason ?? null,
      accepted_at:
        input.action === "approve" && settings.acceptance !== "funds"
          ? new Date()
          : null,
    });
    return getBankTransferState(scope, input.order_id);
  });
}
export async function getBankTransferState(
  scope: MedusaContainer,
  orderId: string,
) {
  const s = await submission(scope, orderId);
  if (!s) return null;
  return projectBankState(
    orderId,
    s,
    await nativeOrder(scope, orderId),
    await getBankProof(scope, orderId),
  );
}
function projectBankState(
  orderId: string,
  s: any,
  native: any,
  proof: ReturnType<typeof publicProof>,
) {
  const settings = bankSnapshotSchema.parse(s.settings);
  const currency = native.currency_code;
  const seen = new Set<string>();
  let received = 0n;
  for (const collection of native.payment_collections ?? [])
    for (const payment of collection.payments ?? []) {
      for (const capture of payment.captures ?? [])
        if (!seen.has(capture.id)) {
          seen.add(capture.id);
          received += minor(capture.amount, currency, true);
        }
      for (const refund of payment.refunds ?? [])
        if (!seen.has(refund.id)) {
          seen.add(refund.id);
          received -= minor(refund.amount, currency, true);
        }
    }
  const total = minor(native.total, currency, true),
    paid = received > 0n ? received : 0n;
  const funds = paid >= total;
  const active =
    s.committed && s.status !== "rejected" && native.status !== "canceled";
  const accepted =
    active &&
    (settings.acceptance === "customer" ||
      (settings.acceptance === "merchant" && s.status === "approved") ||
      (settings.acceptance === "funds" && funds));
  const preparation_allowed =
    accepted &&
    (settings.release === "accepted" || funds) &&
    (settings.term_release !== "paid" || funds);
  let message: string;
  if (native.status === "canceled") message = "Order canceled";
  else if (s.status === "rejected")
    message = "Proof rejected — action required";
  else if (!s.committed) message = "Transfer confirmation pending";
  else if (!accepted)
    message =
      settings.acceptance === "funds"
        ? "Order awaiting funds"
        : "Order awaiting merchant approval";
  else if (!preparation_allowed)
    message = "Order confirmed — preparation after funds are received";
  else message = "Order accepted — preparation allowed";
  return {
    status: s.status,
    order_id: orderId,
    customer_id: s.customer_id,
    totals: {
      total: major(total, currency),
      paid: major(paid, currency),
      remaining: major(total > paid ? total - paid : 0n, currency),
      currency_code: currency,
    },
    settings,
    committed: s.committed,
    acceptance: settings.acceptance,
    proof_required: settings.proof_required,
    instructions: settings.instructions,
    reference: settings.reference ?? String(native.display_id ?? orderId),
    proof,
    accepted,
    preparation_allowed,
    message,
    review_reason: s.review_reason,
  };
}

export type BankTransferProjection = {
  state: Awaited<ReturnType<typeof getBankTransferState>>;
  settings: BankSettings | BankSnapshot;
  proofs: NonNullable<ReturnType<typeof publicProof>>[];
  order?: any;
};
export async function getBankTransferProjections(
  scope: MedusaContainer,
  orderIds: string[],
) {
  const ids = [...new Set(orderIds)];
  const result = new Map<string, BankTransferProjection>();
  if (!ids.length) return result;
  const [settings, submissions, proofs, orders] = await Promise.all([
    getBankSettings(scope),
    svc(scope).listBankTransferSubmissions(
      { order_id: ids },
      { take: ids.length },
    ),
    svc(scope).listBankTransferProofs(
      { resource_type: "order", resource_id: ids },
      {
        select: [
          "id",
          "resource_id",
          "filename",
          "mime_type",
          "size",
          "created_at",
        ],
        order: { created_at: "DESC" },
        take: null,
      },
    ),
    scope.resolve<any>(ContainerRegistrationKeys.QUERY).graph({
      entity: "order",
      fields: orderFields,
      filters: { id: ids },
      pagination: { take: ids.length },
    }),
  ]);
  const submitted = new Map(submissions.map((s) => [s.order_id, s]));
  const nativeById = new Map(
    orders.data.map((order: any) => [order.id, order]),
  );
  const proofById = new Map(proofs.map((proof) => [proof.id, proof]));
  const latest = new Map<string, NonNullable<ReturnType<typeof publicProof>>>();
  for (const proof of proofs)
    if (!latest.has(proof.resource_id))
      latest.set(proof.resource_id, publicProof(proof)!);
  for (const id of ids) {
    const row = submitted.get(id);
    const order = nativeById.get(id);
    if (row && !order) invalid("Order not found");
    const pinnedProof = row?.proof_id ? proofById.get(row.proof_id) : null;
    const chosenProof = row?.proof_id
      ? publicProof(pinnedProof?.resource_id === id ? pinnedProof : null)
      : (latest.get(id) ?? null);
    const state = row ? projectBankState(id, row, order, chosenProof) : null;
    const proof = state?.proof ?? latest.get(id);
    result.set(id, {
      state,
      order,
      settings: state?.settings ?? settings,
      proofs: proof ? [proof] : [],
    });
  }
  return result;
}

export async function listResourceProofs(
  scope: MedusaContainer,
  type: "cart" | "order",
  id: string,
) {
  const rows = await svc(scope).listBankTransferProofs(
    { resource_type: type, resource_id: id },
    {
      select: ["id", "filename", "mime_type", "size", "created_at"],
      order: { created_at: "DESC" },
      take: 1,
    },
  );
  return rows.map((p) => publicProof(p)!);
}
export async function prepareCartBankIntent(
  scope: MedusaContainer,
  cart: any,
  policy?: Partial<BankPolicy>,
) {
  if (cart.metadata?.b2b_context && !policy)
    denied("Use the company-scoped bank transfer API");
  const sessions = (cart.payment_collection?.payment_sessions ?? []).filter(
    (s: any) => isBankProvider(s.provider_id),
  );
  if (!sessions.length) return null;
  const [prior] = await svc(scope).listBankTransferIntents({
    cart_id: cart.id,
  });
  if (cart.completed_at && prior?.order_id) return null;
  const settings = {
    ...(await getBankSettings(scope)),
    ...bankPolicySchema.parse(policy ?? {}),
  };
  if (!settings.enabled) denied("Bank transfer is disabled");
  if (!cart.customer_id) denied("Sign in before bank transfer checkout");
  for (const session of sessions)
    if (
      session.currency_code !== cart.currency_code ||
      minor(session.amount, cart.currency_code, true) !==
        minor(cart.total, cart.currency_code, true)
    )
      invalid("Bank payment amount changed; refresh payment session");
  const [proof] = await svc(scope).listBankTransferProofs(
    {
      resource_type: "cart",
      resource_id: cart.id,
      customer_id: cart.customer_id,
    },
    {
      select: ["id", "commercial_digest"],
      order: { created_at: "DESC" },
      take: 1,
    },
  );
  const activeSession =
    sessions.find((s: any) => !["canceled", "error"].includes(s.status)) ??
    sessions[0];
  if (typeof activeSession?.data?.instructions === "string")
    settings.instructions = activeSession.data.instructions;
  const frozen = {
    ...settings,
    ...(typeof activeSession?.data?.reference === "string"
      ? { reference: activeSession.data.reference }
      : {}),
  };
  const digest = commercialDigest(cart);
  if (proof && proof.commercial_digest !== digest)
    invalid("Bank proof no longer matches this cart; upload a new proof");
  if (settings.proof_required && !proof)
    invalid("A bank transfer proof is required before confirming this order");
  const values = {
    cart_id: cart.id,
    customer_id: cart.customer_id,
    settings: frozen,
    commercial_digest: digest,
    proof_id: proof?.id ?? null,
    order_id: null,
  };
  return prior
    ? svc(scope).updateBankTransferIntents({ id: prior.id, ...values })
    : svc(scope).createBankTransferIntents(values);
}
export async function bindCartBankIntent(
  scope: MedusaContainer,
  orderId: string,
  cartId: string,
  allowBusiness = false,
) {
  const [intent] = await svc(scope).listBankTransferIntents({
    cart_id: cartId,
  });
  if (!intent) return null;
  const native = await nativeOrder(scope, orderId);
  if (native.metadata?.b2b_context && !allowBusiness) return null;
  return lock(scope, orderId, async () => {
    const prior = await submission(scope, orderId);
    if (prior?.committed) return prior;
    const cart = await nativeCart(scope, cartId);
    if (commercialDigest(cart) !== intent.commercial_digest)
      invalid(
        "Cart changed after bank validation; review it and upload a current proof",
      );
    if (intent.proof_id)
      await svc(scope).updateBankTransferProofs({
        id: intent.proof_id,
        resource_type: "order",
        resource_id: orderId,
        commercial_digest: commercialDigest(native),
      });
    const settings = bankSnapshotSchema.parse(intent.settings);
    const values = {
      order_id: orderId,
      customer_id: intent.customer_id,
      settings,
      status: "pending" as const,
      committed: true,
      proof_id: intent.proof_id,
      accepted_at: settings.acceptance === "customer" ? new Date() : null,
    };
    const row = prior
      ? await svc(scope).updateBankTransferSubmissions({
          id: prior.id,
          ...values,
        })
      : await svc(scope).createBankTransferSubmissions(values);
    await svc(scope).updateBankTransferIntents({
      id: intent.id,
      order_id: orderId,
    });
    return row;
  });
}
export async function compensateCartBankBinding(
  scope: MedusaContainer,
  orderId: string,
  cartId: string,
) {
  const [intent] = await svc(scope).listBankTransferIntents({
    cart_id: cartId,
  });
  await removeBankSubmission(scope, orderId);
  if (intent?.proof_id)
    await svc(scope).updateBankTransferProofs({
      id: intent.proof_id,
      resource_type: "cart",
      resource_id: cartId,
      commercial_digest: intent.commercial_digest,
    });
  if (intent)
    await svc(scope).updateBankTransferIntents({
      id: intent.id,
      order_id: null,
    });
}
export async function ensurePersonalOrderSubmission(
  scope: MedusaContainer,
  orderId: string,
) {
  const existing = await submission(scope, orderId);
  if (existing) return existing;
  const native = await nativeOrder(scope, orderId);
  if (native.metadata?.b2b_context) return null;
  const { data } = await scope
    .resolve<any>(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order_cart",
      fields: ["cart_id"],
      filters: { order_id: orderId },
    });
  return data[0]?.cart_id
    ? bindCartBankIntent(scope, orderId, data[0].cart_id)
    : null;
}
