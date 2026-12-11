import assert from "node:assert/strict"
import test from "node:test"
import { emailProviderModules } from "../src/lib/email-provider.ts"

test("no explicit email provider preserves Medusa Cloud automatic email", () => {
  for (const env of [{}, { NODE_ENV: "production" }, { RESEND_API_KEY: "", RESEND_FROM_EMAIL: "" }])
    assert.deepEqual(emailProviderModules(env), [])
})
test("Resend registration requires both explicit credentials", () => {
  for (const env of [{ RESEND_API_KEY: "test-only" }, { RESEND_FROM_EMAIL: "shop@example.test" }, { RESEND_API_KEY: "test-only", RESEND_FROM_EMAIL: "Shop\r\nBcc: other@example.test" }])
    assert.throws(() => emailProviderModules(env), /RESEND_API_KEY and RESEND_FROM_EMAIL/)
  assert.deepEqual(emailProviderModules({ RESEND_API_KEY: "test-only", RESEND_FROM_EMAIL: "Shop <shop@example.test>" }), [{
    resolve: "@medusajs/medusa/notification", options: { providers: [{ resolve: "@mantajs/core/notification-resend", id: "manta-resend", options: { channels: ["email"], api_key: "test-only", from: "Shop <shop@example.test>" } }] },
  }])
})
