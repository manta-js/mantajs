/** Register the optional host bridge in the current request scope. Medusa v2
 * does not discover application src/loaders. This grants no resource access:
 * the adapter revalidates persisted attribution and current Buyer membership. */
export function registerBankTransferAccess(
  scope: { hasRegistration(name: string): boolean; register(name: string, value: any): unknown },
  method: string,
  originalUrl: string,
  dependencies: { create(scope: any): unknown; value(adapter: unknown): any }
) {
  const path = originalUrl.split("?")[0]
  const bankRoute = ["GET", "HEAD", "POST"].includes(method) &&
    /^\/store\/bank-transfers(?:\/|$)/.test(path)
  const merchantBankRoute = ["GET", "HEAD", "POST"].includes(method) &&
    /^\/admin\/(?:b2b\/)?bank-transfers(?:\/|$)/.test(path)
  const companyPayment = method === "POST" &&
    /^\/store\/b2b\/companies\/[a-zA-Z0-9_-]+\/carts\/[a-zA-Z0-9_-]+\/(?:complete|payment-sessions)\/?$/.test(path)
  if ((!bankRoute && !companyPayment && !merchantBankRoute) ||
    !scope.hasRegistration("b2b_core") ||
    !scope.hasRegistration("bank_transfer") ||
    scope.hasRegistration("bankTransferAccess")) return
  scope.register("bankTransferAccess", dependencies.value(dependencies.create(scope)))
}
