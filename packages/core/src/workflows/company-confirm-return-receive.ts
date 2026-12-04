import type { BigNumberInput } from "@medusajs/framework/types";
import { MathBN, MedusaError, Modules } from "@medusajs/framework/utils";
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import {
  acquireLockStep,
  confirmReturnReceiveWorkflow,
  previewOrderChangeStep,
  releaseLockStep,
  updateReturnItemsStep,
  updateReturnsStep,
} from "@medusajs/medusa/core-flows";
import {
  companyReturnLockKey,
  COMPANY_RETURN_LOCK_TIMEOUT,
  COMPANY_RETURN_LOCK_EXPIRE,
} from "../lib/company-return-lock";

type ReturnItem = {
  id: string;
  item_id: string;
  quantity: BigNumberInput;
  received_quantity?: BigNumberInput | null;
  damaged_quantity?: BigNumberInput | null;
};
export type ReceiptReturn = {
  id: string;
  order_id: string;
  status: string;
  canceled_at?: unknown;
  items: ReturnItem[];
};
export type ReceiptChange = {
  id: string;
  order_id: string;
  return_id?: string | null;
  change_type: string;
  status: string;
  actions?: {
    action: string;
    reference?: string | null;
    reference_id?: string | null;
    details?: { reference_id?: string; quantity?: BigNumberInput } | null;
  }[];
};
type Input = { return_id: string; confirmed_by?: string };

const invalid = (message: string): never => {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
};

/** Native 2.23.1 confirmation applies the current receipt to Order and stock,
 * but writes its delta into ReturnItem. Keep this decision separate from those
 * native effects: received_quantity includes both restocked and damaged units. */
export function planCumulativeReturnReceipt(orderReturn: ReceiptReturn, change: ReceiptChange) {
  if (
    orderReturn.canceled_at ||
    !["requested", "partially_received"].includes(orderReturn.status) ||
    change.return_id !== orderReturn.id ||
    change.order_id !== orderReturn.order_id ||
    change.change_type !== "return_receive" ||
    !["pending", "requested"].includes(change.status)
  ) invalid("An active receipt for this return is required");

  const updates = new Map<string, { received: BigNumberInput; damaged: BigNumberInput }>();
  let hasPositiveQuantity = false;
  for (const action of change.actions ?? []) {
    if (!["RECEIVE_RETURN_ITEM", "RECEIVE_DAMAGED_RETURN_ITEM"].includes(action.action)) continue;
    const item = orderReturn.items.find((row) => row.item_id === action.details?.reference_id);
    const quantity = action.details?.quantity;
    if (
      !item || action.reference !== "return" || action.reference_id !== orderReturn.id ||
      quantity == null || !MathBN.convert(quantity).isFinite() || MathBN.lt(quantity, 0)
    ) invalid("Invalid return receipt item");
    hasPositiveQuantity ||= MathBN.gt(quantity!, 0);
    // Keep touched zero-delta items too: native confirmation can overwrite
    // their previous cumulative quantity with zero before this correction.
    const previous = updates.get(item!.id) ?? { received: 0, damaged: 0 };
    updates.set(item!.id, {
      received: MathBN.add(previous.received, quantity!).toString(),
      damaged: action.action === "RECEIVE_DAMAGED_RETURN_ITEM"
        ? MathBN.add(previous.damaged, quantity!).toString()
        : previous.damaged,
    });
  }
  if (!hasPositiveQuantity) invalid("At least one positive return receipt quantity is required");

  const items = orderReturn.items.map((item) => {
    const previousReceived = item.received_quantity ?? 0;
    const previousDamaged = item.damaged_quantity ?? 0;
    const received = MathBN.add(previousReceived, updates.get(item.id)?.received ?? 0);
    const damaged = MathBN.add(previousDamaged, updates.get(item.id)?.damaged ?? 0);
    if (
      ![item.quantity, previousReceived, previousDamaged].every((value) =>
        MathBN.convert(value).isFinite() && MathBN.gte(value, 0)) ||
      MathBN.gt(previousDamaged, previousReceived) ||
      MathBN.gt(received, item.quantity) || MathBN.gt(damaged, received)
    ) invalid("Cannot receive more items than requested for this return");
    return {
      id: item.id,
      quantity: item.quantity,
      received_quantity: received.toString(),
      damaged_quantity: damaged.toString(),
    };
  });
  return {
    return_id: orderReturn.id,
    order_id: orderReturn.order_id,
    items: items.filter((item) => updates.has(item.id)).map(({ quantity: _quantity, ...item }) => item),
    status: items.every((item) => MathBN.eq(item.received_quantity, item.quantity))
      ? "received" as const : "partially_received" as const,
  };
}

const b2bSnapshotReturnReceiptStep = createStep(
  "b2b-snapshot-return-receipt",
  async (input: Input, { container }) => {
    const orderService = container.resolve(Modules.ORDER);
    const orderReturn = await orderService.retrieveReturn(input.return_id, { relations: ["items"] });
    const changes = await orderService.listOrderChanges({
      order_id: orderReturn.order_id,
      return_id: orderReturn.id,
      status: ["pending", "requested"],
    }, { relations: ["actions"] });
    if (changes.length !== 1) invalid("An active receipt for this return is required");
    // The pinned OrderChangeDTO still lists the legacy change_type values;
    // native beginReceiveReturn persists "return_receive". Validate that DTO at
    // this local boundary instead of altering the host's public type package.
    return new StepResponse(planCumulativeReturnReceipt(orderReturn, changes[0] as unknown as ReceiptChange));
  },
);

/** Compose public native workflows/compensating steps, without patching Medusa.
 * Company authorization belongs to the guarded HTTP route; the generic runner
 * refuses this workflow. The snapshot validates receipt identity, not tenancy.
 * Mirrored Company Return mutations take the same key around their handler.
 * This does not serialize arbitrary direct backend/native RMA calls.
 * runAsStep retains grouped business events until this outer workflow succeeds.
 * Module CRUD events and SQL operations do not form one global DB transaction. */
export const b2bConfirmReturnReceiveWorkflow = createWorkflow(
  "b2b-confirm-return-receive",
  (input: Input) => {
    const key = transform(input, ({ return_id }) => companyReturnLockKey(return_id));
    const locked = acquireLockStep({ key, timeout: COMPANY_RETURN_LOCK_TIMEOUT, ttl: COMPANY_RETURN_LOCK_EXPIRE, executeOnSubWorkflow: true });
    const snapshot = b2bSnapshotReturnReceiptStep(transform({ input, locked }, ({ input }) => input));
    const confirmed = confirmReturnReceiveWorkflow.runAsStep({
      input: transform({ input, snapshot }, ({ input }) => input),
    });
    const items = updateReturnItemsStep(transform({ snapshot, confirmed }, ({ snapshot }) => snapshot.items))
      .config({ name: "b2b-cumulative-return-items" });
    const updated = updateReturnsStep(transform({ snapshot, items }, ({ snapshot }) => [{
      id: snapshot.return_id,
      status: snapshot.status,
      ...(snapshot.status === "received" ? { received_at: new Date() } : {}),
    }])).config({ name: "b2b-cumulative-return-status" });
    const preview = previewOrderChangeStep(transform({ snapshot, updated }, ({ snapshot }) => snapshot.order_id))
      .config({ name: "b2b-cumulative-return-preview" });
    const released = releaseLockStep(transform({ key, preview }, ({ key }) => ({
      key, executeOnSubWorkflow: true,
    })));
    return new WorkflowResponse(transform({ preview, released }, ({ preview }) => preview));
  },
);
