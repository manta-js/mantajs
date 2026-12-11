import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { Modules } from "@medusajs/framework/utils"
import { customerPasswordResetLink, customerPasswordResetEmailContent, customerPasswordResetEmailFrom } from "../lib/customer-password-reset"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { randomUUID } from "node:crypto"

export default async function customerPasswordReset({ event: { data }, container }: SubscriberArgs<{ entity_id: string; actor_type: string; token: string }>) {
  if (data.actor_type !== "customer") return
  const url = customerPasswordResetLink(process.env.STARTER_STOREFRONT_URL, data.token)
  const capture = process.env.STARTER_PASSWORD_RESET_CAPTURE_DIR
  if (capture) {
    if (process.env.STARTER_LOCAL_PREVIEW !== "true" || !["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname))
      throw new Error("Password reset capture requires an explicit local preview and loopback storefront")
    await mkdir(capture, { recursive: true, mode: 0o700 })
    await writeFile(join(capture, randomUUID()+".json"), JSON.stringify({ to: data.entity_id, template: "customer-password-reset", url }), { flag: "wx", mode: 0o600 })
    return
  }
  const content = customerPasswordResetEmailContent(url)
  const from = customerPasswordResetEmailFrom(process.env)
  await container.resolve(Modules.NOTIFICATION).createNotifications({
    to: data.entity_id, ...(from ? { from } : {}), channel: "email", template: "customer-password-reset", content,
    data: { reset_url: url },
  })
}
export const config: SubscriberConfig = { event: "auth.password_reset" }
