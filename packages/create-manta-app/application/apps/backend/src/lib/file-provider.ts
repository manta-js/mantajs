import { existsSync, realpathSync } from "node:fs"
import { basename, dirname, relative, resolve, sep } from "node:path"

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
  // The supported production launcher runs from .medusa/server. Storage belongs
  // to the backend root in both modes and must survive recursive build cleanup.
  const runtimeRoot = resolve(".");
  const backendRoot = basename(runtimeRoot) === "server" && basename(dirname(runtimeRoot)) === ".medusa"
    ? resolve(runtimeRoot, "../..")
    : runtimeRoot;
  const buildRoot = resolve(backendRoot, ".medusa/server");
  const publicRoots = [resolve(backendRoot, "static"), resolve(runtimeRoot, "static")];
  const configuredPrivate = environment.STARTER_PRIVATE_UPLOAD_DIR ?? ".medusa/private";
  if (!configuredPrivate.trim()) throw new Error("Private storage must be separate from public uploads");
  const privateRoot = resolve(backendRoot, configuredPrivate);
  const canonical = (value: string): string => {
    if (existsSync(value)) return realpathSync(value);
    const parent = dirname(value);
    return parent === value ? value : resolve(canonical(parent), relative(parent, value));
  };
  const inside = (parent: string, child: string) => {
    const delta = relative(parent, child);
    return delta === "" || (delta !== ".." && !delta.startsWith(".." + sep));
  };
  const canonicalPrivate = canonical(privateRoot);
  const canonicalBuild = canonical(buildRoot);
  if (inside(canonicalBuild, canonicalPrivate) || inside(canonicalPrivate, canonicalBuild))
    throw new Error("Private storage must be separate from disposable build output");
  if (publicRoots.some(publicRoot => {
    const canonicalPublic = canonical(publicRoot);
    return inside(canonicalPublic, canonicalPrivate) || inside(canonicalPrivate, canonicalPublic);
  })) throw new Error("Private storage must be separate from the public upload directory");
  return {
    resolve: "@medusajs/medusa/file",
    options: { providers: [{
      resolve: "@medusajs/medusa/file-local",
      id: "local",
      options: { upload_dir: "static", private_upload_dir: privateRoot, backend_url },
    }] },
  };
}
