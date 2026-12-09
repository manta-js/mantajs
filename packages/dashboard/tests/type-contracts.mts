// Compile-time regressions: these calls must remain invalid under strict mode.
// This file is included by tsconfig.tests.json; it is not a node:test suite.
import config from "../config/index.mts"
import { scopeQueryKey } from "../src/lib/commerce-space/space.ts"
import { buildInventory } from "../scripts/inventory.mts"
import { applyEdits } from "../scripts/install.mts"

export function compileTimeRegressions(): void {
  // @ts-expect-error Only the two supported commerce spaces are valid.
  scopeQueryKey("wholesale", ["orders"])
  // @ts-expect-error Query keys must be arrays, preserving prefix invalidation.
  scopeQueryKey("b2b", "orders")
  // @ts-expect-error Selection modes must identify built assets or source.
  config.composeVite(undefined, { mode: "custom", dir: "/dashboard" })
  // @ts-expect-error Installed dependency ranges are strings, never numbers.
  buildInventory({ projectDir: "/merchant", srcDir: "/dashboard/src", packageJson: { dependencies: { react: 19 } } })
  // @ts-expect-error Text edits require numeric offsets into the original source.
  applyEdits("admin: {}", [{ start: "0", end: 9, text: "admin: select({})" }])
}
