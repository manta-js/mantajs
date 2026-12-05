import { createHash } from "node:crypto";
import {
  getBankSettings,
  isBankProvider,
  bankPaymentData,
} from "./bank-transfer";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import {
  createOrderPaymentCollectionWorkflow,
  createPaymentSessionsWorkflow,
  capturePaymentWorkflow,
  markPaymentCollectionAsPaid,
  refundPaymentWorkflow,
} from "@medusajs/core-flows";
import { requireCompany } from "@mantajs/core/workflows";
import {
  paymentService,
  getPaymentPolicy,
  paymentPolicyLock,
  paymentMethodSchema,
} from "./policy";
import { paymentProviderData, installmentStatus } from "./effective-policy";
import {
  buildSchedule,
  minorUnits,
  nativeMinorUnits,
  majorUnits,
  invalid,
  type BuiltSchedule,
} from "./schedule";
export type PreparedSchedule = {
  company_id: string;
  policy_version: number;
  policy_token: string;
  policy_provenance: Awaited<ReturnType<typeof getPaymentPolicy>>["provenance"];
  resource_id?: string;
  method_code: string;
  schedule: BuiltSchedule;
  signature: string;
};
const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const svc = (scope: MedusaContainer) => paymentService(scope);
const lock = <T>(
  scope: MedusaContainer,
  orderId: string,
  fn: () => Promise<T>,
): Promise<T> =>
  scope
    .resolve(Modules.LOCKING)
    .execute(`company-payment-order:${orderId}`, fn);
const n = (value: any): number => Number(value?.numeric ?? value);
async function graph(
  scope: MedusaContainer,
  entity: string,
  filters: any,
  fields: string[],
) {
  return (
    await scope
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({ entity, filters, fields })
  ).data as any[];
}
async function order(scope: MedusaContainer, orderId: string) {
  const [o] = await graph(scope, "order", { id: orderId }, [
    "id",
    "currency_code",
    "total",
    "status",
    "metadata",
    "summary",
    "payment_collections.id",
  ]);
  if (!o) invalid("Order not found");
  return o;
}
export async function validateOrderCompany(
  scope: MedusaContainer,
  companyId: string,
  orderId: string,
  actorId?: string,
) {
  if (actorId) await requireCompany(scope, companyId, actorId);
  const [binding] = await scope
    .resolve<any>("b2b_core")
    .listOrderContexts({ order_id: orderId, company_id: companyId });
  const o = await order(scope, orderId);
  if (!binding || o.metadata?.b2b_context?.company_id !== companyId)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Order not available in this company",
    );
  return o;
}
export async function prepareOrderSchedule(
  scope: MedusaContainer,
  input: {
    company_id: string;
    method_code: string;
    total: number | string;
    currency_code: string;
    anchor: string;
    policy_version?: number;
    resource_id?: string;
  },
): Promise<PreparedSchedule> {
  return scope
    .resolve(Modules.LOCKING)
    .execute(paymentPolicyLock(input.company_id), async () => {
      const policy = await getPaymentPolicy(
        scope,
        input.company_id,
        input.resource_id,
      );
      if (
        input.policy_version !== undefined &&
        policy.version !== input.policy_version
      )
        invalid("Payment agreement changed; review payment options again");
      const method = policy.payment_options.find(
        (m) => m.code === input.method_code,
      );
      if (!method)
        throw new MedusaError(
          MedusaError.Types.FORBIDDEN,
          "Payment option is not available for this company",
        );
      if (
        method.provider_data?.payment_method_types?.includes("sepa_debit") &&
        input.currency_code.toLowerCase() !== "eur"
      )
        invalid("SEPA debit requires an EUR order");
      const schedule = buildSchedule(
        method,
        input.total,
        input.currency_code,
        input.anchor,
      );
      if (schedule.installments.every((i) => isBankProvider(i.provider_id))) {
        const bank = await getBankSettings(scope);
        schedule.release =
          bank.release === "funds" || method.terms?.release === "paid"
            ? "paid"
            : "commitment";
      }
      const data = {
        company_id: input.company_id,
        policy_version: policy.version,
        policy_token: policy.provenance.token,
        policy_provenance: policy.provenance,
        ...(input.resource_id ? { resource_id: input.resource_id } : {}),
        method_code: method.code,
        schedule,
      };
      return { ...data, signature: digest(data) };
    });
}
function assertPrepared(p: PreparedSchedule) {
  const { signature, ...data } = p;
  if (digest(data) !== signature) invalid("Invalid prepared payment schedule");
}
async function findSchedule(scope: MedusaContainer, orderId: string) {
  const [s] = await svc(scope).listOrderPaymentSchedules({ order_id: orderId });
  return s;
}
/** Returns {schedule:{id,order_id,company_id,agreement_version,snapshot,status,revision,native_total,currency_code}, installments:[{id,code,amount,paid,remaining,provider_id,due_event,due_at,status}], requests:[{id,amount,payment_collection_id,payment_session_id,status}], totals:{total,paid,remaining}}. No PSP secrets are included. */
export async function getOrderSchedule(
  scope: MedusaContainer,
  orderId: string,
) {
  const schedule = await findSchedule(scope, orderId);
  if (!schedule)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Order payment schedule not found",
    );
  const installments = await svc(scope).listPaymentInstallments(
    { schedule_id: schedule.id },
    { order: { created_at: "ASC" } },
  );
  const requests = await svc(scope).listPaymentRequests({ order_id: orderId });
  const currency = schedule.currency_code;
  const allocations = await svc(scope).listPaymentAllocations({
    schedule_id: schedule.id,
  });
  const outstandingRequest = (r: (typeof requests)[number]) => {
    const applied = allocations
      .filter((a) => a.payment_collection_id === r.payment_collection_id)
      .reduce(
        (v, a) =>
          v +
          (a.kind === "capture" ? 1n : -1n) * minorUnits(n(a.amount), currency),
        0n,
      );
    const outstanding = minorUnits(n(r.amount), currency) - applied;
    return outstanding > 0n ? outstanding : 0n;
  };
  let reserved = 0n,
    authorized = 0n;
  for (const request of requests) {
    if (!["creating", "pending", "authorized"].includes(request.status))
      continue;
    const outstanding = outstandingRequest(request);
    reserved += outstanding;
    if (request.status === "authorized") authorized += outstanding;
  }
  const paid = installments.reduce(
    (v, i) => v + minorUnits(n(i.paid), currency),
    0n,
  );
  const total = minorUnits(n(schedule.native_total), currency);
  return {
    schedule,
    installments: installments.map((i) => ({
      ...i,
      amount: n(i.amount),
      paid: n(i.paid),
      status: installmentStatus(
        { amount: n(i.amount), paid: n(i.paid), due_at: i.due_at },
        schedule.status === "canceled",
      ),
      remaining: majorUnits(
        minorUnits(n(i.amount), currency) - minorUnits(n(i.paid), currency),
        currency,
      ),
    })),
    requests: requests.map((r) => ({
      id: r.id,
      amount: n(r.amount),
      payment_collection_id: r.payment_collection_id,
      payment_session_id: r.payment_session_id,
      status: r.status,
    })),
    totals: {
      total: majorUnits(total, currency),
      paid: majorUnits(paid, currency),
      reserved: majorUnits(reserved, currency),
      authorized: majorUnits(authorized, currency),
      remaining:
        schedule.status === "canceled" ? 0 : majorUnits(total - paid, currency),
    },
  };
}
export async function commitOrderSchedule(
  scope: MedusaContainer,
  input: {
    order_id: string;
    company_id: string;
    prepared: PreparedSchedule;
    initial_payment_collection_id?: string;
  },
) {
  return lock(scope, input.order_id, async () => {
    assertPrepared(input.prepared);
    if (
      input.prepared.resource_id &&
      input.prepared.resource_id !== input.order_id
    )
      invalid("Payment schedule resource mismatch");
    if (input.company_id !== input.prepared.company_id)
      invalid("Payment schedule company mismatch");
    const o = await validateOrderCompany(
      scope,
      input.company_id,
      input.order_id,
    );
    const p = input.prepared;
    if (
      o.currency_code !== p.schedule.currency_code ||
      nativeMinorUnits(n(o.total), o.currency_code) !==
        minorUnits(p.schedule.total, o.currency_code)
    )
      invalid("Order total changed; review the payment schedule");
    let existing = await findSchedule(scope, input.order_id);
    if (existing && existing.signature !== p.signature)
      invalid("Order already has different payment terms");
    if (!existing)
      existing = await svc(scope).createOrderPaymentSchedules({
        order_id: input.order_id,
        company_id: input.company_id,
        agreement_version: p.policy_version,
        snapshot: {
          ...p.schedule,
          policy_provenance: p.policy_provenance,
          policy_token: p.policy_token,
          resource_id: p.resource_id ?? null,
        },
        signature: p.signature,
        native_total: p.schedule.total,
        currency_code: p.schedule.currency_code,
      });
    for (const i of p.schedule.installments) {
      const [present] = await svc(scope).listPaymentInstallments({
        schedule_id: existing.id,
        code: i.code,
      });
      if (!present)
        await svc(scope).createPaymentInstallments({
          schedule_id: existing.id,
          code: i.code,
          amount: i.amount,
          paid: 0,
          provider_id: i.provider_id,
          due_event: i.due_event,
          due_at: i.due_at ? new Date(i.due_at) : null,
          days: i.days,
          status: "planned",
        });
    }
    if (input.initial_payment_collection_id) {
      const requests = await svc(scope).listPaymentRequests({
        order_id: input.order_id,
        payment_collection_id: input.initial_payment_collection_id,
      });
      if (!requests.length)
        invalid("Initial payment collection was not prepared by this schedule");
    }
    await reconcileUnlocked(scope, input.order_id);
    return getOrderSchedule(scope, input.order_id);
  });
}
export async function deleteOrderSchedule(
  scope: MedusaContainer,
  orderId: string,
) {
  return lock(scope, orderId, async () => {
    const s = await findSchedule(scope, orderId);
    if (!s) return;
    for (const [list, del] of [
      ["listPaymentAllocations", "deletePaymentAllocations"],
      ["listPaymentInstallments", "deletePaymentInstallments"],
      ["listPaymentScheduleEvents", "deletePaymentScheduleEvents"],
    ] as const) {
      const rows = await (svc(scope)[list] as any)({ schedule_id: s.id });
      if (rows.length)
        await (svc(scope)[del] as any)(rows.map((r: any) => r.id));
    }
    await svc(scope).deleteOrderPaymentSchedules(s.id);
  });
}
async function createRequest(
  scope: MedusaContainer,
  input: {
    order_id: string;
    request_key: string;
    amount: number;
    currency_code: string;
    provider_id: string;
    allocation_plan: { code: string; amount: number }[];
    actor_id?: string;
    data?: Record<string, unknown>;
    manual_reference?: string;
  },
) {
  let [request] = await svc(scope).listPaymentRequests({
    request_key: input.request_key,
  });
  if (
    request &&
    (n(request.amount) !== input.amount ||
      request.provider_id !== input.provider_id ||
      JSON.stringify(request.allocation_plan) !==
        JSON.stringify(input.allocation_plan))
  )
    invalid("Idempotency key was already used for a different payment");
  if (!request)
    request = await svc(scope).createPaymentRequests({
      order_id: input.order_id,
      request_key: input.request_key,
      amount: input.amount,
      currency_code: input.currency_code,
      provider_id: input.provider_id,
      allocation_plan: input.allocation_plan,
      created_by: input.actor_id ?? null,
      manual_reference: input.manual_reference ?? null,
      status: "creating",
    });
  if (request.status === "canceled") invalid("Payment request was canceled");
  if (!request.payment_collection_id) {
    const { result } = await createOrderPaymentCollectionWorkflow(scope).run({
      input: { order_id: input.order_id, amount: input.amount },
      context: { transactionId: `${request.id}-collection` },
    });
    const collection = result?.[0];
    if (!collection) invalid("Native payment collection was not created");
    request = await svc(scope).updatePaymentRequests({
      id: request.id,
      payment_collection_id: collection.id,
      status: "pending",
    });
  }
  const [collection] = await graph(
    scope,
    "payment_collection",
    { id: request.payment_collection_id },
    ["id", "amount", "currency_code", "status"],
  );
  let session: any;
  if (!input.manual_reference) {
    if (request.payment_session_id) {
      session = (
        await graph(
          scope,
          "payment_session",
          { id: request.payment_session_id },
          ["id", "status", "provider_id", "data"],
        )
      )[0];
      if (
        session &&
        !["authorized", "captured"].includes(session.status) &&
        input.data &&
        Object.keys(input.data).length
      ) {
        session = await scope.resolve(Modules.PAYMENT).updatePaymentSession({
          id: session.id,
          amount: input.amount,
          currency_code: input.currency_code,
          data: isBankProvider(input.provider_id)
            ? {
                ...session.data,
                session_id: session.id,
                ...(await bankPaymentData(
                  scope,
                  {
                    resource_id: input.order_id,
                    amount: input.amount,
                    currency_code: input.currency_code,
                  },
                  input.data,
                )),
              }
            : { ...session.data, ...input.data },
        });
      }
    } else {
      const providerData = isBankProvider(input.provider_id)
        ? await bankPaymentData(
            scope,
            {
              resource_id: input.order_id,
              amount: input.amount,
              currency_code: input.currency_code,
            },
            input.data ?? {},
          )
        : (input.data ?? {});
      const { result } = await createPaymentSessionsWorkflow(scope).run({
        input: {
          payment_collection_id: request.payment_collection_id!,
          provider_id: input.provider_id,
          customer_id: input.actor_id,
          data: providerData,
        },
        context: { transactionId: `${request.id}-session` },
      });
      session = result;
      await svc(scope).updatePaymentRequests({
        id: request.id,
        payment_session_id: session.id,
      });
    }
  }
  return { request, collection, session, amount: input.amount };
}
/** Called with a trusted prepared snapshot during the root conversion workflow. OrderContext can be added just after this step; the draft order must already carry the same server-owned b2b_context. */
export async function prepareInitialPayment(
  scope: MedusaContainer,
  orderId: string,
  prepared: PreparedSchedule,
  actorId: string,
  data: Record<string, unknown> = {},
) {
  return lock(scope, orderId, async () => {
    assertPrepared(prepared);
    if (prepared.resource_id && prepared.resource_id !== orderId)
      invalid("Payment schedule resource mismatch");
    await requireCompany(scope, prepared.company_id, actorId);
    const o = await order(scope, orderId);
    if (
      o.metadata?.b2b_context?.company_id !== prepared.company_id ||
      o.currency_code !== prepared.schedule.currency_code ||
      nativeMinorUnits(n(o.total), o.currency_code) !==
        minorUnits(prepared.schedule.total, o.currency_code)
    )
      invalid("Initial payment does not match the order");
    const amount = prepared.schedule.amount_due_now;
    if (!amount) return { amount: 0, payments: [] };
    const due = prepared.schedule.installments.filter(
      (i) =>
        i.due_at &&
        Date.parse(i.due_at) <= Date.parse(prepared.schedule.anchor),
    );
    const groups = new Map<string, typeof due>();
    for (const i of due)
      groups.set(i.provider_id, [...(groups.get(i.provider_id) ?? []), i]);
    const payments: Awaited<ReturnType<typeof createRequest>>[] = [];
    for (const [provider, parts] of groups) {
      const groupAmount = majorUnits(
        parts.reduce(
          (v, i) => v + minorUnits(i.amount, prepared.schedule.currency_code),
          0n,
        ),
        prepared.schedule.currency_code,
      );
      const baseKey = `${orderId}:initial:${provider}`;
      const previous = (
        await svc(scope).listPaymentRequests({ order_id: orderId })
      ).filter(
        (r) =>
          r.request_key === baseKey || r.request_key.startsWith(baseKey + ":"),
      );
      const active = previous.find((r) => r.status !== "canceled");
      const attemptKey =
        active?.request_key ??
        (previous.length ? `${baseKey}:${previous.length + 1}` : baseKey);
      payments.push(
        await createRequest(scope, {
          order_id: orderId,
          request_key: attemptKey,
          amount: groupAmount,
          currency_code: prepared.schedule.currency_code,
          provider_id: provider,
          allocation_plan: parts.map((i) => ({
            code: i.code,
            amount: i.amount,
          })),
          actor_id: actorId,
          data: paymentProviderData(prepared.schedule.method, provider, data),
        }),
      );
    }
    return {
      amount,
      payments,
      ...(payments.length === 1
        ? { collection: payments[0].collection, session: payments[0].session }
        : {}),
    };
  });
}
async function requestContext(
  scope: MedusaContainer,
  companyId: string,
  orderId: string,
  requestId: string,
  actorId?: string,
) {
  await validateOrderCompany(scope, companyId, orderId, actorId);
  const request = await svc(scope).retrievePaymentRequest(requestId);
  if (request.order_id !== orderId)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Payment request is not available",
    );
  return request;
}
export async function createInstallmentPaymentRequest(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    installment_id: string;
    actor_id?: string;
    amount?: number | string;
    idempotency_key: string;
    data?: Record<string, unknown>;
  },
) {
  return lock(scope, input.order_id, async () => {
    await validateOrderCompany(
      scope,
      input.company_id,
      input.order_id,
      input.actor_id,
    );
    await reconcileUnlocked(scope, input.order_id);
    const view = await getOrderSchedule(scope, input.order_id);
    if (view.schedule.status !== "active")
      invalid("Order payment schedule is canceled");
    const i = view.installments.find((i) => i.id === input.installment_id);
    if (!i) invalid("Installment not available");
    const key = `${input.order_id}:${input.idempotency_key}`;
    const [prior] = await svc(scope).listPaymentRequests({ request_key: key });
    const amount =
      input.amount === undefined
        ? prior
          ? n(prior.amount)
          : i.remaining
        : majorUnits(
            minorUnits(input.amount, view.schedule.currency_code),
            view.schedule.currency_code,
          );
    if (!prior) {
      if (i.status === "planned") invalid("Installment is not due yet");
      if (amount <= 0 || amount > i.remaining)
        invalid("Payment amount exceeds the amount due");
      const pending = (
        await svc(scope).listPaymentRequests({
          order_id: input.order_id,
          status: ["creating", "pending", "authorized"],
        })
      ).filter((r) =>
        (r.allocation_plan as any[]).some((p) => p.code === i.code),
      );
      if (pending.length)
        invalid(
          "An active payment request already exists for this installment; resume or cancel it",
        );
    }
    return createRequest(scope, {
      order_id: input.order_id,
      request_key: key,
      amount,
      currency_code: view.schedule.currency_code,
      provider_id: i.provider_id,
      allocation_plan: [{ code: i.code, amount }],
      actor_id: input.actor_id,
      data: paymentProviderData(
        paymentMethodSchema.parse((view.schedule.snapshot as any).method),
        i.provider_id,
        input.data,
      ),
    });
  });
}
export async function authorizeInstallmentPayment(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    request_id: string;
    actor_id: string;
  },
) {
  return lock(scope, input.order_id, async () => {
    const request = await requestContext(
      scope,
      input.company_id,
      input.order_id,
      input.request_id,
      input.actor_id,
    );
    const schedule = await findSchedule(scope, input.order_id);
    if (
      !schedule ||
      schedule.status !== "active" ||
      request.status === "canceled"
    )
      invalid("Payment request is canceled");
    if (!request.payment_session_id)
      invalid("Payment session is not initialized");
    const payment = await scope
      .resolve(Modules.PAYMENT)
      .authorizePaymentSession(request.payment_session_id, {});
    if (payment) {
      await svc(scope).updatePaymentRequests({
        id: request.id,
        status: "authorized",
      });
      await capturePaymentWorkflow(scope).run({
        input: { payment_id: payment.id },
        context: { transactionId: `${request.id}-capture` },
      });
    }
    await reconcileUnlocked(scope, input.order_id);
    const session = (
      await graph(
        scope,
        "payment_session",
        { id: request.payment_session_id },
        ["id", "status", "provider_id", "data"],
      )
    )[0];
    return {
      session,
      payment: payment ? { id: payment.id } : null,
      ...(await getOrderSchedule(scope, input.order_id)),
    };
  });
}
async function reconcileUnlocked(
  scope: MedusaContainer,
  orderId: string,
): Promise<void> {
  const s = await findSchedule(scope, orderId);
  if (!s) return;
  const o = await order(scope, orderId);
  const currency = s.currency_code;
  const installments = await svc(scope).listPaymentInstallments(
    { schedule_id: s.id },
    { order: { created_at: "ASC" } },
  );
  const requests = await svc(scope).listPaymentRequests({ order_id: orderId });
  const paidByCode = new Map(installments.map((i) => [i.code, 0n]));
  for (const r of requests) {
    if (!r.payment_collection_id) continue;
    const [collection] = await graph(
      scope,
      "payment_collection",
      { id: r.payment_collection_id },
      [
        "id",
        "status",
        "payments.id",
        "payments.captures.id",
        "payments.captures.amount",
        "payments.refunds.id",
        "payments.refunds.amount",
        "amount",
        "payment_sessions.id",
        "payments.captured_at",
      ],
    );
    if (!collection) continue;
    let captured = 0n,
      refunded = 0n;
    const movements: {
      id: string;
      kind: "capture" | "refund";
      amount: bigint;
      payment_id: string;
    }[] = [];
    for (const p of collection.payments ?? []) {
      for (const c of p.captures ?? []) {
        const amount = nativeMinorUnits(n(c.amount), currency);
        captured += amount;
        movements.push({ id: c.id, kind: "capture", amount, payment_id: p.id });
      }
      for (const f of p.refunds ?? []) {
        const amount = nativeMinorUnits(n(f.amount), currency);
        refunded += amount;
        movements.push({ id: f.id, kind: "refund", amount, payment_id: p.id });
      }
    }
    if (refunded > captured) invalid("Native refunds exceed captures");
    if (
      captured === 0n &&
      collection.status !== "canceled" &&
      collection.amount !== undefined &&
      nativeMinorUnits(n(collection.amount), currency) !==
        minorUnits(n(r.amount), currency)
    ) {
      await cancelRequestUnlocked(scope, r);
      continue;
    }
    if (r.request_key === `${orderId}:native:${r.payment_collection_id}`) {
      if (captured !== minorUnits(n(r.amount), currency)) {
        const plan = waterfallPlan(
          installments,
          paidByCode,
          captured,
          currency,
        );
        await svc(scope).updatePaymentRequests({
          id: r.id,
          amount: majorUnits(captured, currency),
          allocation_plan: plan,
        });
        r.amount = majorUnits(captured, currency);
        r.allocation_plan = plan;
      }
    }
    const plan = r.allocation_plan as { code: string; amount: number }[];
    let net = captured - refunded;
    for (const p of plan) {
      const amount = minorUnits(p.amount, currency);
      const applied = net < amount ? net : amount;
      paidByCode.set(p.code, (paidByCode.get(p.code) ?? 0n) + applied);
      net -= applied;
    }
    if (net > 0n)
      invalid("Native capture exceeds requested installment amount");
    let captureOffset = 0n,
      refundOffset = 0n;
    let remainingCaptured = captured;
    const capturedPlan = plan.map((p) => {
      const capacity = minorUnits(p.amount, currency);
      const used = remainingCaptured < capacity ? remainingCaptured : capacity;
      remainingCaptured -= used;
      return { code: p.code, amount: majorUnits(used, currency) };
    });
    for (const m of movements) {
      let remaining = m.amount;
      const rows = m.kind === "capture" ? plan : [...capturedPlan].reverse();
      let offset = m.kind === "capture" ? captureOffset : refundOffset;
      for (const p of rows) {
        const capacity = minorUnits(p.amount, currency);
        if (offset >= capacity) {
          offset -= capacity;
          continue;
        }
        const alloc =
          remaining < capacity - offset ? remaining : capacity - offset;
        if (alloc > 0n) {
          const key = `${m.kind}:${m.id}:${p.code}`;
          const [exists] = await svc(scope).listPaymentAllocations({
            movement_key: key,
          });
          if (!exists)
            await svc(scope).createPaymentAllocations({
              schedule_id: s.id,
              installment_code: p.code,
              movement_key: key,
              native_id: m.id,
              kind: m.kind,
              amount: majorUnits(alloc, currency),
              payment_id: m.payment_id,
              payment_collection_id: r.payment_collection_id,
            });
          remaining -= alloc;
        }
        offset = 0n;
        if (remaining === 0n) break;
      }
      if (m.kind === "capture") captureOffset += m.amount;
      else refundOffset += m.amount;
    }
    const status =
      r.status === "canceled" || collection.status === "canceled"
        ? "canceled"
        : captured >= minorUnits(n(r.amount), currency)
          ? "paid"
          : ["authorized", "partially_authorized"].includes(collection.status)
            ? "authorized"
            : r.status;
    await svc(scope).updatePaymentRequests({ id: r.id, status });
  }
  // Native edits can create a generic full-balance placeholder. Keep the accepted schedule as the request authority;
  // import actual native financial records, and remove empty placeholders so future requests never duplicate them.
  let imported = false;
  for (const link of o.payment_collections ?? []) {
    if (requests.some((r) => r.payment_collection_id === link.id)) continue;
    const [c] = await graph(scope, "payment_collection", { id: link.id }, [
      "id",
      "amount",
      "status",
      "payments.id",
      "payments.captured_at",
      "payments.captures.id",
      "payments.captures.amount",
      "payment_sessions.id",
    ]);
    if (!c || c.status === "canceled") continue;
    const captured = (c.payments ?? []).reduce(
      (v: bigint, p: any) =>
        v +
        (p.captures ?? []).reduce(
          (a: bigint, m: any) => a + nativeMinorUnits(n(m.amount), currency),
          0n,
        ),
      0n,
    );
    if (captured === 0n) {
      for (const p of c.payments ?? [])
        await scope.resolve(Modules.PAYMENT).cancelPayment(p.id);
      for (const session of c.payment_sessions ?? [])
        await scope.resolve(Modules.PAYMENT).deletePaymentSession(session.id);
      await scope
        .resolve(Modules.PAYMENT)
        .updatePaymentCollections(c.id, { status: "canceled" as any });
      continue;
    }
    const plan = waterfallPlan(installments, paidByCode, captured, currency);
    await svc(scope).createPaymentRequests({
      order_id: orderId,
      request_key: `${orderId}:native:${c.id}`,
      amount: majorUnits(captured, currency),
      currency_code: currency,
      provider_id: "native_external",
      allocation_plan: plan,
      payment_collection_id: c.id,
      status: "paid",
    });
    for (const p of plan)
      paidByCode.set(
        p.code,
        (paidByCode.get(p.code) ?? 0n) + minorUnits(p.amount, currency),
      );
    imported = true;
  }
  if (imported) return reconcileUnlocked(scope, orderId);
  const nativeTotal = nativeMinorUnits(n(o.total), currency);
  const paidTotal = [...paidByCode.values()].reduce((a, b) => a + b, 0n);
  if (paidTotal > nativeTotal)
    invalid(
      "Native order is overpaid; refund the excess before revising the schedule",
    );
  const amounts = installments.map((i) => minorUnits(n(i.amount), currency));
  let delta = nativeTotal - amounts.reduce((a, b) => a + b, 0n);
  if (delta > 0n && amounts.length) {
    amounts[amounts.length - 1] += delta;
    delta = 0n;
  } else if (delta < 0n) {
    for (let k = amounts.length - 1; k >= 0 && delta < 0n; k--) {
      const capacity =
        amounts[k] - (paidByCode.get(installments[k].code) ?? 0n);
      const remove = capacity < -delta ? capacity : -delta;
      amounts[k] -= remove;
      delta += remove;
    }
  }
  if (delta !== 0n)
    invalid(
      "Native order total cannot be reconciled with captured installments",
    );
  const canceled = s.status === "canceled" || o.status === "canceled";
  for (let k = 0; k < installments.length; k++) {
    const i = installments[k],
      paid = paidByCode.get(i.code) ?? 0n;
    const status = installmentStatus(
      {
        amount: majorUnits(amounts[k], currency),
        paid: majorUnits(paid, currency),
        due_at: i.due_at,
      },
      canceled,
    );
    await svc(scope).updatePaymentInstallments({
      id: i.id,
      amount: majorUnits(amounts[k], currency),
      paid: majorUnits(paid, currency),
      status,
    });
  }
  const changed = minorUnits(n(s.native_total), currency) !== nativeTotal;
  await svc(scope).updateOrderPaymentSchedules({
    id: s.id,
    native_total: majorUnits(nativeTotal, currency),
    revision: s.revision + (changed ? 1 : 0),
    ...(canceled ? { status: "canceled" as const } : {}),
  });
}
function waterfallPlan(
  installments: any[],
  paid: Map<string, bigint>,
  capture: bigint,
  currency: string,
) {
  let remaining = capture;
  const plan: { code: string; amount: number }[] = [];
  for (const i of installments) {
    const capacity =
      minorUnits(n(i.amount), currency) - (paid.get(i.code) ?? 0n);
    const amount = remaining < capacity ? remaining : capacity;
    if (amount > 0n) {
      plan.push({ code: i.code, amount: majorUnits(amount, currency) });
      remaining -= amount;
    }
    if (remaining === 0n) break;
  }
  if (remaining > 0n)
    invalid(
      "Native captures exceed the order schedule; refund the overpayment",
    );
  return plan;
}
export async function reconcileOrderSchedule(
  scope: MedusaContainer,
  orderId: string,
) {
  return lock(scope, orderId, async () => {
    await reconcileUnlocked(scope, orderId);
    return getOrderSchedule(scope, orderId);
  });
}
export async function recordManualPayment(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    installment_id: string;
    actor_id: string;
    amount: number | string;
    idempotency_key: string;
    reference: string;
  },
) {
  return lock(scope, input.order_id, async () => {
    await validateOrderCompany(scope, input.company_id, input.order_id);
    await reconcileUnlocked(scope, input.order_id);
    const view = await getOrderSchedule(scope, input.order_id);
    if (view.schedule.status !== "active") invalid("Schedule is canceled");
    const i = view.installments.find((i) => i.id === input.installment_id);
    if (!i) invalid("Installment not available");
    const amount = majorUnits(
      minorUnits(input.amount, view.schedule.currency_code),
      view.schedule.currency_code,
    );
    const key = `${input.order_id}:manual:${input.idempotency_key}`;
    const [prior] = await svc(scope).listPaymentRequests({ request_key: key });
    if (!prior && (amount <= 0 || amount > i.remaining))
      invalid("Receipt exceeds the outstanding amount");
    if (!prior) {
      const pending = await svc(scope).listPaymentRequests({
        order_id: input.order_id,
        status: ["creating", "pending", "authorized"],
      });
      for (const request of pending)
        if (request.allocation_plan.some((p) => p.code === i.code))
          await cancelRequestUnlocked(scope, request);
    }
    const result = await createRequest(scope, {
      order_id: input.order_id,
      request_key: key,
      amount,
      currency_code: view.schedule.currency_code,
      provider_id: "pp_system_default",
      allocation_plan: [{ code: i.code, amount }],
      actor_id: input.actor_id,
      manual_reference: input.reference,
    });
    if (result.collection?.status === "not_paid")
      await markPaymentCollectionAsPaid(scope).run({
        input: {
          order_id: input.order_id,
          payment_collection_id: result.collection.id,
          captured_by: input.actor_id,
        },
        context: { transactionId: `${result.request.id}-manual-capture` },
      });
    await reconcileUnlocked(scope, input.order_id);
    return getOrderSchedule(scope, input.order_id);
  });
}
export async function recordScheduleEvent(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    event: "invoice" | "shipment";
    at: string;
    idempotency_key: string;
    actor_id: string;
  },
) {
  return lock(scope, input.order_id, async () => {
    await validateOrderCompany(scope, input.company_id, input.order_id);
    const s = await findSchedule(scope, input.order_id);
    if (!s || s.status !== "active") invalid("Active schedule not found");
    if (!Number.isFinite(Date.parse(input.at)))
      invalid("A valid event date is required");
    const key = `${s.id}:${input.idempotency_key}`;
    const [prior] = await svc(scope).listPaymentScheduleEvents({
      event_key: key,
    });
    if (prior) {
      if (
        prior.event !== input.event ||
        new Date(prior.occurred_at).toISOString() !==
          new Date(input.at).toISOString()
      )
        invalid("Event idempotency key was reused");
    } else
      await svc(scope).createPaymentScheduleEvents({
        schedule_id: s.id,
        event_key: key,
        event: input.event,
        occurred_at: new Date(input.at),
        created_by: input.actor_id,
      });
    const rows = await svc(scope).listPaymentInstallments({
      schedule_id: s.id,
      due_event: input.event,
    });
    for (const i of rows)
      if (!i.due_at)
        await svc(scope).updatePaymentInstallments({
          id: i.id,
          due_at: new Date(
            new Date(prior?.occurred_at ?? input.at).getTime() +
              i.days * 86400000,
          ),
        });
    await reconcileUnlocked(scope, input.order_id);
    return getOrderSchedule(scope, input.order_id);
  });
}
export async function refundSchedulePayment(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    payment_id: string;
    amount: number;
    idempotency_key: string;
    actor_id: string;
  },
) {
  return lock(scope, input.order_id, async () => {
    await validateOrderCompany(scope, input.company_id, input.order_id);
    const [p] = await graph(scope, "payment", { id: input.payment_id }, [
      "id",
      "payment_collection_id",
    ]);
    const requests = await svc(scope).listPaymentRequests({
      order_id: input.order_id,
      payment_collection_id: p?.payment_collection_id ?? "missing",
    });
    if (!requests.length) invalid("Payment is not allocated to this order");
    await refundPaymentWorkflow(scope).run({
      input: {
        payment_id: input.payment_id,
        amount: input.amount,
        idempotency_key: input.idempotency_key,
        created_by: input.actor_id,
      },
    });
    await reconcileUnlocked(scope, input.order_id);
    return getOrderSchedule(scope, input.order_id);
  });
}
async function cancelRequestUnlocked(scope: MedusaContainer, r: any) {
  if (r.status === "paid") invalid("Captured payment requires a native refund");
  if (r.payment_collection_id) {
    const [c] = await graph(
      scope,
      "payment_collection",
      { id: r.payment_collection_id },
      [
        "id",
        "status",
        "payments.id",
        "payments.captured_at",
        "captured_amount",
      ],
    );
    if (n(c?.captured_amount ?? 0) > 0 || c?.status === "completed")
      invalid("Captured payment requires a native refund");
    for (const p of c?.payments ?? [])
      if (!p.captured_at)
        await scope.resolve(Modules.PAYMENT).cancelPayment(p.id);
    if (r.payment_session_id) {
      const [session] = await graph(
        scope,
        "payment_session",
        { id: r.payment_session_id },
        ["id"],
      );
      if (session)
        await scope
          .resolve(Modules.PAYMENT)
          .deletePaymentSession(r.payment_session_id);
    }
    await scope
      .resolve(Modules.PAYMENT)
      .updatePaymentCollections(r.payment_collection_id, {
        status: "canceled" as any,
      });
  }
  await svc(scope).updatePaymentRequests({ id: r.id, status: "canceled" });
}
export async function cancelScheduleRequest(
  scope: MedusaContainer,
  companyId: string,
  orderId: string,
  requestId: string,
) {
  return lock(scope, orderId, async () => {
    const r = await requestContext(scope, companyId, orderId, requestId);
    if (r.status !== "canceled") await cancelRequestUnlocked(scope, r);
    await reconcileUnlocked(scope, orderId);
    return getOrderSchedule(scope, orderId);
  });
}
export async function cancelOrderSchedule(
  scope: MedusaContainer,
  companyId: string,
  orderId: string,
) {
  return lock(scope, orderId, async () => {
    const o = await validateOrderCompany(scope, companyId, orderId);
    if (o.status !== "canceled")
      invalid("Cancel the native order before canceling its schedule");
    const s = await findSchedule(scope, orderId);
    if (s)
      await svc(scope).updateOrderPaymentSchedules({
        id: s.id,
        status: "canceled",
      });
    await reconcileUnlocked(scope, orderId);
    return getOrderSchedule(scope, orderId);
  });
}

/** Root conversion compensation. Never compensates a capture by fabricating a cancellation; refund native funds first. */
export async function cancelInitialPayment(
  scope: MedusaContainer,
  orderId: string,
  requestIds?: string[],
) {
  return lock(scope, orderId, async () => {
    const rows = (
      await svc(scope).listPaymentRequests({ order_id: orderId })
    ).filter(
      (r) =>
        r.request_key.startsWith(`${orderId}:initial:`) &&
        (!requestIds || requestIds.includes(r.id)),
    );
    for (const r of rows) {
      if (r.status === "canceled") continue;
      if (r.payment_collection_id) {
        const [c] = await graph(
          scope,
          "payment_collection",
          { id: r.payment_collection_id },
          ["id", "payments.captures.amount", "payments.refunds.amount"],
        );
        let captured = 0n,
          refunded = 0n;
        for (const p of c?.payments ?? []) {
          for (const m of p.captures ?? [])
            captured += nativeMinorUnits(n(m.amount), r.currency_code);
          for (const m of p.refunds ?? [])
            refunded += nativeMinorUnits(n(m.amount), r.currency_code);
        }
        if (captured > refunded)
          invalid("Refund captured initial funds natively before compensation");
        if (captured > 0n) {
          await svc(scope).updatePaymentRequests({
            id: r.id,
            status: "canceled",
          });
          continue;
        }
      }
      await cancelRequestUnlocked(scope, r);
    }
  });
}
