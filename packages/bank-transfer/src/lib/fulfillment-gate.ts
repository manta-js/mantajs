import { MedusaError } from "@medusajs/framework/utils";
import { getBankTransferState, nativeOrder } from "./bank-transfer";

const fulfillmentPath =
  /^\/admin\/(?:b2b\/)?orders\/([^/]+)\/fulfillments(?:\/[^/]+\/shipments)?$/i;

/**
 * Company orders are delegated to the Company payment adapter, which applies
 * this bank state and the Company terms. Only the Core attribution qualifies an
 * order, and only while that adapter is installed: order metadata stays
 * editable, so it never skips the generic bank policy.
 */
async function delegatedToCompanyPayments(scope: any, orderId: string) {
  if (
    !scope.hasRegistration?.("b2b_core") ||
    !scope.hasRegistration?.("b2b_company_payment_options")
  )
    return false;
  const [attribution] = await scope
    .resolve("b2b_core")
    .listOrderContexts({ order_id: orderId }, { take: 1 });
  return !!attribution;
}

/** Native and B2B order prefixes: an unpaid bank order is not prepared. */
export async function bankFulfillmentGate(req: any, _res: any, next: any) {
  if (req.method !== "POST") return next();
  const match = req.originalUrl.split("?")[0].match(fulfillmentPath);
  if (!match) return next();
  const native = await nativeOrder(req.scope, decodeURIComponent(match[1]));
  if (await delegatedToCompanyPayments(req.scope, native.id)) return next();
  const state = await getBankTransferState(req.scope, native.id);
  if (state && !state.preparation_allowed)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, state.message);
  return next();
}
