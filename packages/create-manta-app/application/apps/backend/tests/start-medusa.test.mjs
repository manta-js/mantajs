import assert from "node:assert/strict"
import { createRequire } from "node:module"
import test from "node:test"
import { fileURLToPath } from "node:url"
const { launchConfiguration } = createRequire(import.meta.url)("../scripts/start-medusa.cjs")

test("the backend uses its saved port and shell overrides for both launch modes", () => {
  for (const mode of ["start", "develop"]) {
    const saved = launchConfiguration(mode, {}, { PORT: "9051", COMMERCE_MODE: "b2b_only" })
    assert.deepEqual(saved.args, [mode, "--port", "9051"])
    assert.equal(saved.env.COMMERCE_MODE, "b2b_only")
    assert.deepEqual(launchConfiguration(mode, { PORT: "9052" }, { PORT: "9051" }).args, [mode, "--port", "9052"])
  }
  for (const port of ["0", "65536", "-1", "12.5", "bad"])
    assert.throws(() => launchConfiguration("start", { PORT: port }), /PORT/)
  assert.throws(() => launchConfiguration("unknown", {}), /Usage/)
})

test("production starts the built application and Admin; development keeps source", () => {
  const production = launchConfiguration("start", {}, {})
  assert.equal(production.cwd, fileURLToPath(new URL("../.medusa/server", import.meta.url)))
  assert.equal(production.env.NODE_ENV, "production")
  const development = launchConfiguration("develop", {}, {})
  assert.equal(development.cwd, fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, ""))
  assert.equal(development.env.NODE_ENV, "development")
  assert.equal(launchConfiguration("start", { NODE_ENV: "test" }, {}).env.NODE_ENV, "test")
})
