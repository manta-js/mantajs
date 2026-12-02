import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const config = require("./index.js")

export const {
  withB2BDashboard,
  composeVite,
  createDashboardAliases,
  resolveDashboardTarget,
  b2bDashboardVitePlugin,
  b2bDraftOrderVitePlugin,
  DEDUPE,
  DRAFT_ORDER_ADMIN,
  ENTRIES,
  PACKAGE_ROOT,
  PLUGIN_NAME,
} = config
export default config
