/** Trusted merchant configuration only; never build a reset destination from request metadata. */
export function customerPasswordResetLink(base: string | undefined, token: string): string {
  if (!base) throw new Error("Configure STARTER_STOREFRONT_URL for customer password recovery")
  const url = new URL(base)
  if (url.username || url.password || url.search || url.hash ||
    (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))))
    throw new Error("STARTER_STOREFRONT_URL must be HTTPS or loopback HTTP without credentials, query or fragment")
  url.pathname = "/reset-password"
  url.searchParams.set("token", token)
  return url.href
}
