import { MedusaError } from "@medusajs/framework/utils";

export type HttpDemoCookieScope = {
  enabled: boolean;
  databaseUrl: URL;
  backendUrl: URL;
  databaseName: string;
  argv: readonly string[];
};

/** Native production cookies stay unchanged unless this explicitly named,
 * synthetic application is started on an HTTP loopback interface for review.
 */
export function localHttpDemoCookies(scope: HttpDemoCookieScope) {
  if (!scope.enabled) return undefined;
  const loopback = new Set(["127.0.0.1", "localhost"]);
  const hosts = scope.argv.flatMap((arg, index) => {
    if (arg === "--host" || arg === "-H") return [scope.argv[index + 1]];
    if (arg.startsWith("--host=")) return [arg.slice("--host=".length)];
    if (arg.startsWith("-H")) return [arg.slice(2).replace(/^=/, "")];
    return [];
  });
  if (
    scope.backendUrl.protocol !== "http:" ||
    !loopback.has(scope.backendUrl.hostname) ||
    scope.backendUrl.username ||
    scope.backendUrl.password ||
    !hosts.length ||
    hosts.some((host) => typeof host !== "string" || !loopback.has(host)) ||
    !["postgres:", "postgresql:"].includes(scope.databaseUrl.protocol) ||
    !loopback.has(scope.databaseUrl.hostname) ||
    !/^b2b_starter_[a-z0-9_]+$/.test(scope.databaseName) ||
    scope.databaseUrl.pathname !== `/${scope.databaseName}`
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "STARTER_HTTP_DEMO requires an HTTP loopback endpoint, explicit loopback listen host and named synthetic starter database",
    );
  return { secure: false, sameSite: "lax", httpOnly: true } as const;
}
