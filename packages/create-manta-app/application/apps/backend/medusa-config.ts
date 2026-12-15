import { emailProviderModules } from "./src/lib/email-provider"
import { fileProviderModule } from "./src/lib/file-provider"
import { loadEnv, defineConfig } from "@medusajs/framework/utils"
import { dashboardIntegrations } from "./admin-composition"
// BEGIN MANTA IMPORTS
import { companyCreditExtension } from "@mantajs/company-credit/workflows"
import { bankTransferExtension } from "@mantajs/bank-transfer/lib/extension"
// END MANTA IMPORTS

loadEnv(process.env.NODE_ENV || "development", process.cwd())
// BEGIN MANTA OPTIONS
const optionsCore = { commerce: { mode: "mixed" as const }, extensions: [companyCreditExtension, bankTransferExtension] }
const commerceMode: string = optionsCore.commerce.mode
// END MANTA OPTIONS
const adminConfig = { disable: process.env.MEDUSA_ADMIN_DISABLE === "true", storefrontUrl: process.env.STARTER_STOREFRONT_URL }
const adminCookieName = process.env.STARTER_ADMIN_COOKIE_NAME ||
  (commerceMode === "b2b_only" ? "manta_b2b_admin" : "manta_mixed_admin")
if (!/^[A-Za-z0-9_-]{1,64}$/.test(adminCookieName))
  throw new Error("STARTER_ADMIN_COOKIE_NAME must contain 1–64 letters, digits, underscores or hyphens")

module.exports = defineConfig({
  // BEGIN MANTA PLUGINS
  plugins: [
    { resolve: "@mantajs/core", options: optionsCore },
    { resolve: "@mantajs/quotation", options: {} },
    { resolve: "@mantajs/sales-proposals", options: {} },
    { resolve: "@mantajs/company-credit", options: {} },
    { resolve: "@mantajs/lists", options: { personal_enabled: true, company_enabled: true, templates_enabled: true } },
    { resolve: "@mantajs/sales-representative", options: {} },
    { resolve: "@mantajs/bank-transfer", options: {} },
    { resolve: "@mantajs/documents", options: { private_storage_verified: true, private_download_links: false } },
  ],
  // END MANTA PLUGINS
  admin: require("@mantajs/dashboard/config").withB2BDashboard(adminConfig, dashboardIntegrations),
  modules: [fileProviderModule(process.env), ...emailProviderModules(process.env), /* BEGIN MANTA MODULES */ {
    resolve: "@mantajs/bank-transfer/modules/bank-transfer",
  }, {
    resolve: "@medusajs/medusa/payment",
    options: { providers: [{ resolve: "@mantajs/bank-transfer/providers/bank-transfer", id: "bank", options: { instructions: process.env.BANK_TRANSFER_INSTRUCTIONS } }] },
  }, /* END MANTA MODULES */ ...(process.env.REDIS_URL ? [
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
