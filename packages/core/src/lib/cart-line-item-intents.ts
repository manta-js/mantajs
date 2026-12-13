import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules, TransactionState, MedusaError } from "@medusajs/framework/utils";
import { SkipExecutionError } from "@medusajs/framework/orchestration";
import { z } from "@medusajs/framework/zod";

export type CartLineItemIntentInput = {
  schema_version: 1;
  intent_id: string;
  cart_id: string;
  actor_id: string;
  scope: { type: "personal" } | { type: "company"; company_id: string };
  items: { variant_id: string; quantity: number }[];
};
export type CartLineItemIntentResult = { intent_id: string; status: "completed" | "pending" };

export class CartLineItemIntentError extends Error {
  readonly status: 409 | 503;
  readonly code: string;
  constructor(status: 409 | 503, code: string, message: string) {
    super(message); this.name = "CartLineItemIntentError"; this.status = status; this.code = code;
  }
}
const unavailable = () => new CartLineItemIntentError(503, "cart_intent_unavailable", "Cart confirmation is unavailable. Refresh your cart before trying again.");
const conflict = () => new CartLineItemIntentError(409, "cart_intent_conflict", "This intent already belongs to another cart action. Refresh your cart before trying again.");
const line = z.object({ variant_id: z.string().min(1).max(100), quantity: z.number().int().min(1).max(10000) }).strict();
export const cartLineItemIntentBody = z.object({
  intent_id: z.string().uuid().transform(value => value.toLowerCase()),
  items: z.array(line).min(1).max(100),
}).strict();

/** Normalize the delta, never the current Cart quantity or a client price. */
export function normalizeCartLineIntentItems(items: CartLineItemIntentInput["items"]) {
  const parsed = z.array(line).min(1).max(100).safeParse(items), quantities = new Map<string, number>();
  if (!parsed.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Provide valid variant quantities");
  for (const item of parsed.data) {
    const quantity = (quantities.get(item.variant_id) ?? 0) + item.quantity;
    if (quantity > 10000) throw new MedusaError(MedusaError.Types.INVALID_DATA, "A variant quantity cannot exceed 10000 in one intent");
    quantities.set(item.variant_id, quantity);
  }
  return [...quantities].sort(([a], [b]) => a.localeCompare(b)).map(([variant_id, quantity]) => ({ variant_id, quantity }));
}
function canonical(value: unknown): string {
  const order = (entry: any): any => Array.isArray(entry) ? entry.map(order) : entry && typeof entry === "object"
    ? Object.fromEntries(Object.keys(entry).sort().map(key => [key, order(entry[key])])) : entry;
  return JSON.stringify(order(value));
}
function redisUrl(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  try { const url = new URL(value); return ["redis:", "rediss:"].includes(url.protocol) && Boolean(url.hostname); } catch { return false; }
}
/** Check the public, effective ConfigModule; no service internals or process cache. */
function requireDurableConfiguration(container: MedusaContainer) {
  let configuration: any;
  try { configuration = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE); } catch { throw unavailable(); }
  const workflow = configuration?.modules?.[Modules.WORKFLOW_ENGINE], locking = configuration?.modules?.[Modules.LOCKING];
  const defaults = Array.isArray(locking?.options?.providers) ? locking.options.providers.filter((provider: any) => provider.is_default === true) : [];
  const provider = defaults[0], fallback = configuration?.projectConfig?.redisUrl;
  if (!workflow || workflow.disable === true || !["@medusajs/medusa/workflow-engine-redis", "@medusajs/workflow-engine-redis"].includes(workflow.resolve)
    || !locking || locking.disable === true || !["@medusajs/medusa/locking", "@medusajs/locking"].includes(locking.resolve)
    || defaults.length !== 1 || !["@medusajs/medusa/locking-redis", "@medusajs/locking-redis"].includes(provider?.resolve)
    || !redisUrl(workflow.options?.redis?.redisUrl ?? fallback) || !redisUrl(provider.options?.redisUrl ?? fallback)) throw unavailable();
}

/** Durable native operation boundary; authorization belongs to the calling route. */
export async function executeCartLineItemIntent(
  container: MedusaContainer,
  workflowId: string,
  input: CartLineItemIntentInput,
): Promise<CartLineItemIntentResult> {
  requireDurableConfiguration(container);
  const engine: any = container.resolve(Modules.WORKFLOW_ENGINE);
  const transactionId = `manta-cart-line-intent:${input.intent_id}`;
  const result = (status: CartLineItemIntentResult["status"]): CartLineItemIntentResult => ({ intent_id: input.intent_id, status });
  const read = async () => {
    try { return await engine.retrieveWorkflowExecution({ workflow_id: workflowId, transaction_id: transactionId }); }
    catch (error: any) { if (error?.type === "not_found") return null; throw error; }
  };
  const bind = (execution: any) => {
    const stored = execution.context?.data?.payload;
    if (!stored || typeof stored !== "object") throw unavailable();
    if (canonical(stored) !== canonical(input)) throw conflict();
  };
  const before = await read();
  if (before) {
    bind(before);
    if (before.state === TransactionState.DONE) return result("completed");
    // A native effect may already be committed while its parent checkpoint is
    // still non-done, including not_started. Do not resume an ambiguous delta.
    // Pending means reconciliation is needed, not that a worker is alive.
    return result("pending");
  }
  let run: any, failure: unknown, skipped = false;
  try { run = await engine.run(workflowId, { transactionId, input }); }
  catch (error: any) { if (SkipExecutionError.isSkipExecutionError(error)) skipped = true; else failure = error; }
  // Both initial callers may have read "absent". The winning persisted input is
  // checked again before returning any result or another execution's error.
  const after = await read();
  if (after) bind(after);
  if (failure) throw failure;
  if (skipped) return result(after?.state === TransactionState.DONE ? "completed" : "pending");
  const acknowledgement = run?.acknowledgement;
  if (!acknowledgement || typeof acknowledgement.hasFinished !== "boolean") throw unavailable();
  if (acknowledgement.hasFailed) throw new CartLineItemIntentError(409, "cart_intent_failed", "This cart action could not be completed. Refresh your cart before trying again.");
  if (!acknowledgement.hasFinished) return result("pending");
  if (!after || after.state !== TransactionState.DONE) throw unavailable();
  return result("completed");
}
