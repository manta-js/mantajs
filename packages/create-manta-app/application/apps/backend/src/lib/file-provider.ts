/** STARTER_ASSET_URL is the complete public upload directory URL (for example
 * https://cdn.example.test/shop/static); no /static is appended to that override.
 * STARTER_BACKEND_URL is an origin only; its local upload directory is /static.
 */
export function fileProviderModule(environment: Readonly<Record<string, string | undefined>>) {
  const assetUrl = environment.STARTER_ASSET_URL;
  const backendUrl = environment.STARTER_BACKEND_URL ?? "http://localhost:9000";
  const configured = assetUrl ?? backendUrl;
  const name = assetUrl === undefined ? "STARTER_BACKEND_URL" : "STARTER_ASSET_URL";
  let parsed: URL;
  try { parsed = new URL(configured); } catch { throw new Error(`${name} must be an absolute HTTP(S) URL`); }
  if (configured !== configured.trim() || !["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash || configured.includes("?") || configured.includes("#")) {
    throw new Error(`${name} must be an HTTP(S) URL without credentials, query or fragment`);
  }
  if (assetUrl === undefined && parsed.pathname !== "/") {
    throw new Error("STARTER_BACKEND_URL must be an origin without a path; use STARTER_ASSET_URL for an upload directory URL");
  }
  const backend_url = assetUrl === undefined
    ? `${parsed.origin}/static`
    : `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
  return {
    resolve: "@medusajs/medusa/file",
    options: { providers: [{
      resolve: "@medusajs/medusa/file-local",
      id: "local",
      options: { upload_dir: "static", backend_url },
    }] },
  };
}
