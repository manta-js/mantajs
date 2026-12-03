import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError, Modules } from "@medusajs/framework/utils";

export const companyReturnLockKey = (returnId: string) => `b2b-return-receive:${returnId}`;
export const COMPANY_RETURN_LOCK_TIMEOUT = 10;
export const COMPANY_RETURN_LOCK_EXPIRE = 120;

async function runWithReturnLock<TRequest extends MedusaRequest, TResult>(
  req: TRequest,
  res: MedusaResponse,
  handler: (req: TRequest, res: MedusaResponse) => Promise<TResult>,
  returnId: string,
) {
  const locking = req.scope.resolve(Modules.LOCKING);
  return await locking.execute(companyReturnLockKey(returnId), async (signal) => {
    signal?.throwIfAborted();
    return await handler(req, res);
  }, { timeout: COMPANY_RETURN_LOCK_TIMEOUT, expire: COMPANY_RETURN_LOCK_EXPIRE });
}

/** Hold the same public lock as confirmation for the complete handler promise.
 * This is deliberately not HTTP-close middleware: a disconnected response does
 * not mean that native DB/workflow writes have finished. execute owns release
 * (including rejection) and provider lease renewal; its expiry option is expire,
 * not the workflow acquireLockStep's ttl. Native guards/validators still run. */
export function withCompanyReturnLock<TRequest extends MedusaRequest, TResult>(
  handler: (req: TRequest, res: MedusaResponse) => Promise<TResult>,
) {
  return async (req: TRequest, res: MedusaResponse): Promise<TResult> => {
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
export function withCompanyReturnParentLock<TRequest extends MedusaRequest, TResult>(
  parent: "claim" | "exchange",
  handler: (req: TRequest, res: MedusaResponse) => Promise<TResult>,
) {
  return async (req: TRequest, res: MedusaResponse): Promise<TResult> => {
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
