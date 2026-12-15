/** The optional integration is loaded only for document HTTP requests when
 * both modules are installed. Standalone Documents never loads Core. */
export function registerDocumentCommerceAccess(
  scope: { hasRegistration(name: string): boolean; register(name: string, value: unknown): unknown },
  method: string,
  originalUrl: string,
  dependencies: { create(scope: unknown): unknown; value(adapter: unknown): unknown },
) {
  const path = originalUrl.split("?")[0];
  if (!["GET", "HEAD", "POST", "DELETE"].includes(method) ||
    !/^\/admin\/(?:manta|b2b)\/documents(?:\/|$)/.test(path) ||
    !scope.hasRegistration("b2b_core") || !scope.hasRegistration("manta_documents") ||
    scope.hasRegistration("documentCommerceAccess")) return;
  scope.register("documentCommerceAccess", dependencies.value(dependencies.create(scope)));
}
