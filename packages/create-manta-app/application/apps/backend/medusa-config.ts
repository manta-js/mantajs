import { emailProviderModules } from "./src/lib/email-provider"
import { fileProviderModule } from "./src/lib/file-provider"
import { loadEnv, defineConfig } from "@medusajs/framework/utils"
import { getCommerceMode } from "./src/lib/commerce-policy"
import { STARTER_DEFAULT_MODE } from "./src/lib/commerce-mode"
import { dashboardIntegrations } from "./admin-composition"
import { bankTransferModules, enabledFlag, mantaPlugins } from "./src/lib/manta-plugins"

loadEnv(process.env.NODE_ENV || "development", process.cwd())
const nativeB2C = process.env.MANTA_PROFILE === "b2c"
const commerceMode = nativeB2C ? "mixed" : getCommerceMode(process.env.COMMERCE_MODE, STARTER_DEFAULT_MODE)
const adminConfig = { disable: process.env.MEDUSA_ADMIN_DISABLE === "true", storefrontUrl: process.env.STARTER_STOREFRONT_URL }
const adminCookieName = process.env.STARTER_ADMIN_COOKIE_NAME ||
  (commerceMode === "b2b_only" ? "manta_b2b_admin" : "manta_mixed_admin")
if (!/^[A-Za-z0-9_-]{1,64}$/.test(adminCookieName))
  throw new Error("STARTER_ADMIN_COOKIE_NAME must contain 1–64 letters, digits, underscores or hyphens")

module.exports = defineConfig({
  plugins: nativeB2C ? [] : mantaPlugins(process.env),
  admin: nativeB2C || !enabledFlag("MANTA_DASHBOARD",process.env.MANTA_DASHBOARD??"true") ? adminConfig : require("@mantajs/dashboard/config").withB2BDashboard(adminConfig, dashboardIntegrations),
  modules: [fileProviderModule(process.env), ...emailProviderModules(process.env), ...(nativeB2C ? [] : bankTransferModules(process.env)), ...(process.env.REDIS_URL ? [
    {
      resolve: "@medusajs/medusa/locking",
      options: { providers: [{
        resolve: "@medusajs/medusa/locking-redis",
        id: "locking-redis",
        is_default: true,
        options: { redisUrl: process.env.REDIS_URL },
      }] },
    },
    {
      resolve: "@medusajs/medusa/event-bus-redis",
      options: { redisUrl: process.env.REDIS_URL },
    },
    {
      resolve: "@medusajs/medusa/workflow-engine-redis",
      options: { redis: { redisUrl: process.env.REDIS_URL } },
    },
    // Auth still uses the legacy Cache module in this Medusa version.
    { resolve: "@medusajs/medusa/cache-redis", options: { redisUrl: process.env.REDIS_URL } },
    {
      resolve: "@medusajs/medusa/caching",
      options: { providers: [{
        resolve: "@medusajs/medusa/caching-redis",
        id: "caching-redis",
        is_default: true,
        options: { redisUrl: process.env.REDIS_URL },
      }] },
    },
  ] : [])],
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    redisUrl: process.env.REDIS_URL,
    sessionOptions: { name: adminCookieName },
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET,
      cookieSecret: process.env.COOKIE_SECRET,
    },
  },
})
