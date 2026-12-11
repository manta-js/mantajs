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

/** Render the trusted native reset destination, without a provider-side template. */
export function customerPasswordResetEmailContent(url: string) {
  const destination = new URL(url)
  if (customerPasswordResetLink(destination.origin, destination.searchParams.get("token") ?? "") !== destination.href)
    throw new Error("Password reset email requires the trusted reset destination")
  const escaped = destination.href.replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!)
  return {
    subject: "Reset your password",
    html: `<!DOCTYPE html><html lang="en"><body><h1>Reset your password</h1><p>A password reset was requested for your account.</p><p><a href="${escaped}">Reset password</a></p><p>If you did not request this, ignore this email.</p></body></html>`,
  }
}

/** Same single-mailbox contract as Core's optional Cloud sender. */
export function customerPasswordResetEmailFrom(env: Readonly<Record<string, string | undefined>>): string | undefined {
  const from = env.MANTA_EMAIL_FROM
  if (from === undefined || from === "") return undefined
  if (from !== from.trim() || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(from) || /[",;()\\]/.test(from) || !/^[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+$/.test(from) && !/^[^<>]+<[^<>\s@]+@[^<>\s@]+\.[^<>\s@]+>$/.test(from))
    throw new Error("MANTA_EMAIL_FROM must be a sender email or Name <email> without control characters")
  return from
}
