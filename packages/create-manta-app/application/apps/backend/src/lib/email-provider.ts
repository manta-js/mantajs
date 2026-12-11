type EmailEnvironment = Record<string, string | undefined>

/** Leave email unconfigured for Medusa Cloud's automatic email provider.
 * Resend is selected only when both application-owned credentials are supplied.
 */
export function emailProviderModules(env: EmailEnvironment) {
  const apiKey = env.RESEND_API_KEY?.trim()
  const from = env.RESEND_FROM_EMAIL?.trim()
  if (!apiKey && !from) return []
  if (!apiKey || !from || /[\r\n]/.test(from))
    throw new Error("Configure both RESEND_API_KEY and RESEND_FROM_EMAIL to enable Resend")
  return [{
    resolve: "@medusajs/medusa/notification",
    options: { providers: [{
      resolve: "@mantajs/core/notification-resend",
      id: "manta-resend",
      options: { channels: ["email"], api_key: apiKey, from },
    }] },
  }]
}
