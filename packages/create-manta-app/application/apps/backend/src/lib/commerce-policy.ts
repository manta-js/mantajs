export type CommerceMode = "mixed" | "b2b_only"

export function getCommerceMode(
  value?: string,
  fallback: CommerceMode = "mixed"
): CommerceMode {
  const mode = value ?? fallback
  if (mode !== "mixed" && mode !== "b2b_only") {
    throw new Error("COMMERCE_MODE must be mixed or b2b_only")
  }
  return mode
}

const identityFields = new Set([
  "id",
  "email",
  "first_name",
  "last_name",
  "phone",
  "has_account",
  "created_at",
  "updated_at",
])

function normalizedPath(raw: string): string | null {
  try {
    // Reject aliases before they can be interpreted differently by a router.
    const pathname = raw.split("?")[0]
    if (/%2f|%5c/i.test(pathname)) return null
    const path = decodeURIComponent(pathname).toLowerCase()
    if (/[\\%\u0000]/.test(path) || path.includes("//")) return null
    if (path.split("/").some((segment) => segment === "." || segment === ".."))
      return null
    return path.replace(/\/$/, "")
  } catch {
    return null
  }
}

export function storeAccess(
  mode: CommerceMode,
  method: string,
  rawPath: string,
  fields?: unknown
) {
  if (mode === "mixed") return { allowed: true, identityOnly: false }
  const path = normalizedPath(rawPath)
  if (!path) return { allowed: false, identityOnly: false }
  const verb = method.toUpperCase()
  if (verb === "OPTIONS") return { allowed: true, identityOnly: false }
  if (path === "/store/b2b/starter-capabilities")
    return { allowed: verb === "GET", identityOnly: false }
  if (path.startsWith("/store/b2b/starter-capabilities/")) return { allowed: false, identityOnly: false }
  // Core applies its persisted admission policy to this legacy bootstrap route.
  if (path === "/store/b2b/me/companies") {
    return { allowed: verb === "GET" || verb === "POST", identityOnly: false }
  }

  if (path.startsWith("/store/b2b/"))
    return { allowed: true, identityOnly: false }
  if (verb === "GET" && /^\/store\/(regions|locales)(\/[^/]+)?$/.test(path)) {
    return { allowed: true, identityOnly: false }
  }
  // Lists exposes only shop discovery flags here; its native Store controller
  // still requires a publishable key. List resources and mutations stay closed.
  if (verb === "GET" && rawPath.split("?")[0] === "/store/lists-settings")
    return { allowed: true, identityOnly: false }
  // These optional Bank controllers perform their own native-owner/current
  // Buyer checks. A path exemption grants no resource access and does not open
  // native personal Cart/Order CRUD in B2B-only mode.
  if(verb==="GET"&&["/store/payment-providers","/store/bank-transfer-settings"].includes(path))return {allowed:true,identityOnly:false}
  if(/^\/store\/bank-transfers\/(?:carts|orders)\/[a-z0-9_-]+$/.test(path)&&verb==="GET")return {allowed:true,identityOnly:false}
  if(/^\/store\/bank-transfers\/(?:carts|orders)\/[a-z0-9_-]+\/proof$/.test(path)&&verb==="POST")return {allowed:true,identityOnly:false}
  if(/^\/store\/bank-transfers\/(?:carts|orders)\/[a-z0-9_-]+\/proof\/[a-z0-9_-]+\/download$/.test(path)&&verb==="GET")return {allowed:true,identityOnly:false}
  if(/^\/store\/bank-transfers\/carts\/[a-z0-9_-]+\/payment-session$/.test(path)&&verb==="POST")return {allowed:true,identityOnly:false}
  const identityOnly =
    (path === "/store/customers/me" && ["GET", "POST"].includes(verb)) ||
    (path === "/store/customers" && verb === "POST")
  if (identityOnly) {
    const selectors =
      fields === undefined
        ? []
        : typeof fields === "string"
          ? fields.split(",")
          : ["*"]
    const allowed = selectors.every((field) =>
      identityFields.has(field.trim().replace(/^\+/, ""))
    )
    return { allowed, identityOnly: allowed }
  }
  return { allowed: false, identityOnly: false }
}

/** Native Customer responses normally include personal addresses by default.
 * Keep identity endpoints useful without exposing personal commerce in B2B.
 */
export function identityCustomer(customer: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(customer).filter(([field]) => identityFields.has(field))
  )
}
