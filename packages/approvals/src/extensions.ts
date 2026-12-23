import { isCheckoutBuyer } from "./lib/flow";
import { createHash } from "node:crypto";
import type { MedusaContainer } from "@medusajs/framework/types";
import type {
  B2BExtension,
  B2BExtensionContext,
  B2BPurchaseInput,
  B2BCompanyActionInput,
} from "@mantajs/core/extensions";
import { MedusaError } from "@medusajs/framework/utils";
import type ApprovalModuleService from "./modules/approval/service";
import type { Actor, Placement, Receipt } from "./lib/types";
export type { Actor, Placement, Receipt } from "./lib/types";
export const approvalService = (container: MedusaContainer) =>
  container.resolve<ApprovalModuleService>("approval");
type Buyer = {
  id: string;
  customer_id: string;
  company_id: string;
  active: boolean;
  role?: "admin" | "member" | null;
};
/** Always resolve the actual active Company membership. Never trust auth identity metadata. */
export async function resolveApprovalActor(
  container: MedusaContainer,
  company_id: string,
  customer_id: string,
): Promise<Actor> {
  const core = container.resolve("b2b_core") as {
    retrieveCompany: (id: string) => Promise<{ status: string }>;
    listBuyers: (
      filter: Record<string, unknown>,
      config?: Record<string, unknown>,
    ) => Promise<Buyer[]>;
  };
  const company = await core.retrieveCompany(company_id);
  const [buyer] = await core.listBuyers(
    { company_id, customer_id, active: true },
    { take: 1 },
  );
  if (
    company.status !== "active" ||
    !buyer ||
    !buyer.active ||
    buyer.company_id !== company_id ||
    buyer.customer_id !== customer_id ||
    (buyer.role !== "admin" && buyer.role !== "member")
  )
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Active Company membership required",
    );
  return { company_id, buyer_id: buyer.id, customer_id, role: buyer.role };
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonical(v)]),
    );
  return value;
}
export function approvalSnapshotHash(
  snapshot: Readonly<Record<string, unknown>>,
): string {
  return createHash("sha256")
    .update(JSON.stringify(canonical(snapshot)))
    .digest("hex");
}
export type ApprovalPlacementResolver = (
  input: B2BPurchaseInput,
  context: B2BExtensionContext,
) => Promise<
  Omit<
    Placement,
    | "role"
    | "buyer_id"
    | "company_id"
    | "customer_id"
    | "snapshot_hash"
    | "idempotency_key"
  >
>;
import { requireCart } from "@mantajs/core/lib/context";
import { paymentCandidate } from "@mantajs/core/lib/company-payment-snapshot";
import { MathBN } from "@medusajs/framework/utils";

function refuse(): never {
  throw new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    "Purchase requires current approval by a Company Admin",
  );
}
export async function nativeCartCandidate(
  container: MedusaContainer,
  actor: Actor,
  id: string,
  authorizationCheck = false,
) {
  const cart = await requireCart(
    container,
    actor.company_id,
    id,
    actor.customer_id,
  );
  if (
    cart.id !== id ||
    (cart.completed_at && !authorizationCheck) ||
    !cart.items?.length ||
    (cart.raw_total ?? cart.total) == null
  )
    refuse();
  const snapshot = paymentCandidate(cart);
  // Creating the payment collection does not change commercial terms.
  delete snapshot.payment_collection;
  const lines = new Map<string, { title?: string; variant_title?: string }>(
    cart.items.map((item: { id: string }) => [item.id, item]),
  );
  snapshot.items = (snapshot.items as { id: string }[]).map((item) => {
    const line = lines.get(item.id);
    return {
      ...item,
      title: line?.title ?? null,
      variant_title: line?.variant_title ?? null,
    };
  });
  const amount = MathBN.add(
    cart.raw_total ?? cart.total,
    cart.raw_credit_line_total ?? cart.credit_line_total ?? 0,
  ).toFixed();
  return {
    ...(cart.completed_at ? { verify_existing_hold: true } : {}),
    cart_id: id,
    currency_code: cart.currency_code as string,
    amount,
    snapshot: { ...snapshot, company_id: actor.company_id, amount },
  };
}

type DraftInput = {
  resource_reference: { id: string };
  company_id: string;
  customer_id: string;
  actor: { id: string };
  proposition_id: string;
  resource_revision: number;
  acceptance_id: string;
  idempotency_key: string;
};
type OfferStore = {
  listPropositions(
    filter: Record<string, unknown>,
    config: { take: number },
  ): Promise<Array<{ id: string; revision: number; expires_at?: string }>>;
  listPropositionAcceptances(
    filter: Record<string, unknown>,
    config: { take: number },
  ): Promise<
    Array<{
      id: string;
      financial_snapshot: Record<string, unknown>;
      accepted_by_customer_id: string;
    }>
  >;
};
export async function nativeDraftCandidate(
  container: MedusaContainer,
  actor: Actor,
  id: string,
  input?: DraftInput,
) {
  const store = container.resolve<OfferStore>("b2b_proposition_management");
  const company_id = actor.company_id;
  const [proposal] = await store.listPropositions(
    { company_id, draft_order_id: id, status: "published" },
    { take: 1 },
  );
  if (
    !proposal ||
    (proposal.expires_at && Date.parse(proposal.expires_at) <= Date.now())
  )
    refuse();
  const [record] = await store.listPropositionAcceptances(
    {
      company_id,
      proposition_id: proposal.id,
      draft_order_id: id,
      revision: proposal.revision,
    },
    { take: 1 },
  );
  if (
    !record ||
    (input &&
      (proposal.id !== input.proposition_id ||
        record.id !== input.acceptance_id ||
        proposal.revision !== input.resource_revision))
  )
    refuse();
  const snapshot = record.financial_snapshot;
  if (
    snapshot.company_id !== company_id ||
    snapshot.proposition_id !== proposal.id ||
    snapshot.revision !== proposal.revision ||
    typeof snapshot.amount !== "string" ||
    typeof snapshot.currency_code !== "string" ||
    (actor.role === "member" &&
      record.accepted_by_customer_id !== actor.customer_id)
  )
    refuse();
  return {
    cart_id: id,
    currency_code: snapshot.currency_code,
    amount: snapshot.amount,
    snapshot: { ...snapshot, acceptance_id: record.id },
  };
}

async function principal(container: MedusaContainer, actor: Actor, id: string) {
  const approval = await approvalService(container).activeForResource(id);
  if (!approval) return actor;
  if (
    approval.status !== "approved" ||
    !isCheckoutBuyer(approval, actor) ||
    approval.consumed_order_id
  )
    refuse();
  const requester = await resolveApprovalActor(
    container,
    actor.company_id,
    approval.customer_id,
  );
  if (requester.role !== "member" || requester.buyer_id !== approval.buyer_id)
    refuse();
  return { ...requester, approval_id: approval.id, executor: actor };
}

export function createApprovalsExtension(
  options: {
    resolvePlacement?: ApprovalPlacementResolver;
    isEnabled?: (context: B2BExtensionContext) => boolean | Promise<boolean>;
  } = {},
) {
  const enabled = async (context: B2BExtensionContext) =>
    options.isEnabled ? await options.isEnabled(context) : true;
  async function cart(
    input: B2BPurchaseInput,
    context: B2BExtensionContext,
    idempotency_key: string,
    authorizationCheck = false,
  ): Promise<Placement | undefined> {
    if (
      !input.company_id ||
      input.actor.type !== "customer" ||
      !input.actor.id ||
      input.operation !== "cart.complete" ||
      !input.cart_id
    )
      refuse();
    const actor = await resolveApprovalActor(
      context.container,
      input.company_id,
      input.actor.id,
    );
    const owner = await principal(context.container, actor, input.cart_id);
    if (owner.role === "admin") return;
    if (!(await enabled(context))) refuse();
    const candidate = options.resolvePlacement
      ? await options.resolvePlacement(input, context)
      : await nativeCartCandidate(
          context.container,
          actor,
          input.cart_id,
          authorizationCheck,
        );
    if (
      candidate.cart_id !== input.cart_id ||
      candidate.currency_code !== input.currency_code
    )
      refuse();
    return {
      ...candidate,
      ...owner,
      snapshot_hash: approvalSnapshotHash(candidate.snapshot),
      idempotency_key,
    };
  }
  async function draft(
    input: DraftInput,
    context: B2BExtensionContext,
  ): Promise<Placement | undefined> {
    if (!input.customer_id || input.customer_id !== input.actor.id) refuse();
    const actor = await resolveApprovalActor(
      context.container,
      input.company_id,
      input.customer_id,
    );
    const owner = await principal(
      context.container,
      actor,
      input.resource_reference.id,
    );
    if (owner.role === "admin") return;
    if (!(await enabled(context))) refuse();
    const candidate = await nativeDraftCandidate(
      context.container,
      owner,
      input.resource_reference.id,
      input,
    );
    return {
      ...candidate,
      ...owner,
      snapshot_hash: approvalSnapshotHash(candidate.snapshot),
      idempotency_key: "approvals:" + input.idempotency_key,
    };
  }
  async function reserve(
    candidate: Placement | undefined,
    context: B2BExtensionContext,
  ) {
    if (!candidate) return;
    const receipt = await approvalService(context.container).preparePlacement(
      candidate,
    );
    if (!receipt) refuse();
    return receipt;
  }
  async function complete(
    { receipt, order_id }: { receipt: unknown; order_id: string },
    context: B2BExtensionContext,
  ) {
    await approvalService(context.container).completePlacement({
      receipt: parseReceipt(receipt),
      order_id,
    });
  }
  async function compensate(
    { receipt }: { receipt: unknown },
    context: B2BExtensionContext,
  ) {
    await approvalService(context.container).compensatePlacement({
      receipt: parseReceipt(receipt),
    });
  }
  return {
    id: "mantajs.approvals",
    feature: { key: "approvals", label: "Approvals", isEnabled: enabled },
    storeRoutes: [
      { path: "/store/b2b/approvals", methods: ["GET", "POST"], prefix: true },
      { path: "/store/b2b/approval-policies", methods: ["GET", "POST"] },
    ],
    placementApproval: true,
    authorizeCompanyAction: async (
      input: B2BCompanyActionInput,
      context: B2BExtensionContext,
    ) => {
      if (
        (await enabled(context)) &&
        input.action === "cart.prepare" &&
        input.cart_id
      )
        await approvalService(context.container).assertCartMutable(
          input.cart_id,
        );
    },
    authorizeMemberPlacement: async (
      input: B2BPurchaseInput,
      context: B2BExtensionContext,
    ) => {
      try {
        const candidate = await cart(
          input,
          context,
          "approval-preflight:" + input.cart_id,
          true,
        );
        return (
          !!candidate &&
          (await approvalService(context.container).canPlace(candidate))
        );
      } catch {
        return false;
      }
    },
    validatePurchase: async (input, context) => {
      if (input.operation === "cart.items.update" && input.cart_id)
        await approvalService(context.container).assertCartMutable(
          input.cart_id,
        );
    },
    prepareCheckout: async (input, context) => {
      if (input.commerce_type !== "b2b" || input.actor.type === "user") return;
      return reserve(
        await cart(input, context, "approvals:" + input.idempotency_key),
        context,
      );
    },
    completeCheckout: complete,
    compensateCheckout: compensate,
    async canUseApprovedDelivery(
      input: {
        company_id: string;
        customer_id: string;
        draft_order_id: string;
        requester_id: string;
        revision: number;
        proposition_id: string;
      },
      context: B2BExtensionContext,
    ) {
      const actor = await resolveApprovalActor(
        context.container,
        input.company_id,
        input.customer_id,
      );
      const owner = await principal(
        context.container,
        actor,
        input.draft_order_id,
      );
      if (
        !("executor" in owner) ||
        owner.customer_id !== input.requester_id ||
        !(await enabled(context))
      )
        return false;
      const approval = await approvalService(
        context.container,
      ).activeForResource(input.draft_order_id);
      return (
        approval?.id === owner.approval_id &&
        approval.snapshot.revision === input.revision &&
        approval.snapshot.proposition_id === input.proposition_id
      );
    },
    async validateDraftPlacement(
      input: DraftInput,
      context: B2BExtensionContext,
    ) {
      const candidate = await draft(input, context);
      if (
        candidate &&
        !(await approvalService(context.container).canPlace(candidate))
      )
        refuse();
    },
    async prepareDraftPlacement(
      input: DraftInput,
      context: B2BExtensionContext,
    ) {
      return reserve(await draft(input, context), context);
    },
    completeDraftPlacement: complete,
    compensateDraftPlacement: compensate,
  } satisfies B2BExtension & Record<string, unknown>;
}
export type ApprovalsExtension = ReturnType<typeof createApprovalsExtension>;
function parseReceipt(value: unknown): Receipt {
  if (
    !value ||
    typeof value !== "object" ||
    !("id" in value) ||
    typeof value.id !== "string" ||
    !("budget_id" in value) ||
    typeof value.budget_id !== "string" ||
    !("generation" in value) ||
    !Number.isInteger(value.generation) ||
    Number(value.generation) < 1
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid Approval receipt",
    );
  return {
    id: value.id,
    budget_id: value.budget_id,
    generation: Number(value.generation),
  };
}
