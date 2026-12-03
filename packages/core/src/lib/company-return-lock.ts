import type { MedusaRequest } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

export const companyReturnLockKey = (returnId: string) => `b2b-return-receive:${returnId}`;
export const COMPANY_RETURN_LOCK_TIMEOUT = 10;
export const COMPANY_RETURN_LOCK_EXPIRE = 120;

type ScopedReturnRequest = Pick<MedusaRequest, "params" | "scope">;

async function runWithReturnLock<TRequest extends ScopedReturnRequest, TResponse, TResult>(
  req: TRequest,
  res: TResponse,
  handler: (req: TRequest, res: TResponse) => Promise<TResult>,
  returnId: string,
) {
  const locking = req.scope.resolve(Modules.LOCKING);
  const key = companyReturnLockKey(returnId);
  const ownerId = `b2b-return:${randomUUID()}`;
  // Public acquire has no timeout option. Match acquireLockStep's bounded
  // acquisition loop, using the same acquire/release protocol on every provider.
  const deadline = Date.now() + COMPANY_RETURN_LOCK_TIMEOUT * 1000;
  while (true) {
    try {
      await locking.acquire(key, { ownerId, expire: COMPANY_RETURN_LOCK_EXPIRE });
      break;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await wait(300);
    }
  }
  try {
    return await handler(req, res);
  } finally {
    await locking.release(key, { ownerId });
  }
}

/** Hold the same public lock as confirmation for the complete handler promise.
 * This is deliberately not HTTP-close middleware: a disconnected response does
 * not mean that native DB/workflow writes have finished. Release includes the
 * invocation's owner, so an expired owner cannot release a successor's lease.
 * This is a bounded 120-second lease, without automatic renewal. execute is
 * deliberately avoided: Postgres execute and acquire use different lock domains.
 * Native guards/validators still run. */
export function withCompanyReturnLock<TRequest extends ScopedReturnRequest, TResponse, TResult>(
  handler: (req: TRequest, res: TResponse) => Promise<TResult>,
) {
  return async (req: TRequest, res: TResponse): Promise<TResult> => {
    const returnId = req.params.id;
    if (typeof returnId !== "string" || !returnId) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Return ID is required");
    }
    return await runWithReturnLock(req, res, handler, returnId);
  };
}

/** Confirmed Claim/Exchange links already identify their receivable Return.
 * Resolve via the public Order service, then recheck under the Return lock so
 * a changed link is refused instead of canceling a different, unlocked Return.
 * Parents without a Return keep their native cancellation contract. */
export function withCompanyReturnParentLock<TRequest extends ScopedReturnRequest, TResponse, TResult>(
  parent: "claim" | "exchange",
  handler: (req: TRequest, res: TResponse) => Promise<TResult>,
) {
  return async (req: TRequest, res: TResponse): Promise<TResult> => {
    const orderService = req.scope.resolve(Modules.ORDER);
    const readParent = () => parent === "claim"
      ? orderService.retrieveOrderClaim(req.params.id, { select: ["id", "return_id"] })
      : orderService.retrieveOrderExchange(req.params.id, { select: ["id", "return_id"] });
    const record = await readParent();
    if (!record.return_id) return await handler(req, res);
    return await runWithReturnLock(req, res, async (req, res) => {
      if ((await readParent()).return_id !== record.return_id) {
        throw new MedusaError(MedusaError.Types.INVALID_DATA, "The parent return changed before cancellation");
      }
      return await handler(req, res);
    }, record.return_id);
  };
}
