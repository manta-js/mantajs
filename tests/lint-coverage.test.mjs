import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
// Exercise the published root command, not ESLint's programmatic configuration.
// Each run covers all representative files together to keep the check affordable.
const surfaces = [
  "packages/core/src/__lint_probe.ts",
  "packages/dashboard/src/__lint_probe.tsx",
  "packages/core/tests/__lint_probe.test.ts",
  "packages/dashboard/tests/__lint_probe.test.mjs",
  "packages/dashboard/tests/__lint_probe.test.js",
  "packages/core/scripts/__lint_probe.mjs",
  "packages/dashboard/scripts/__lint_probe.cjs",
  "packages/dashboard/scripts/__lint_probe.js",
  "tests/__lint_probe.test.mjs",
  "scripts/__lint_probe.mjs",
  "scripts/__lint_probe.cjs",
  "scripts/__lint_probe.js",
  "__lint_probe.mjs",
]
const runLint = () => spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "lint", "--", "--format", "json"], { cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 })
const results = result => JSON.parse(result.stdout.slice(result.stdout.indexOf("[")))

test("nominal lint checks valid sources and refuses debugger and unreachable code across source, tests and scripts", () => {
  const createdDirs = []
  const createdFiles = []
  try {
    for (const relative of surfaces) {
      const file = path.join(root, relative)
      assert.equal(fs.existsSync(file), false, relative)
      if (!fs.existsSync(path.dirname(file))) {
        fs.mkdirSync(path.dirname(file), { recursive: true })
        createdDirs.push(path.dirname(file))
      }
      fs.writeFileSync(file, "const value = () => 1; value();\n", { flag: "wx" })
      createdFiles.push(file)
    }
    const positive = runLint()
    assert.equal(positive.status, 0, positive.stderr || positive.stdout)
    const covered = new Set(results(positive).map(row => path.relative(root, row.filePath)))
    for (const relative of surfaces) assert.ok(covered.has(relative), `nominal lint must select ${relative}`)
    for (const relative of surfaces) fs.writeFileSync(path.join(root, relative), "function probe() { debugger; return 1; probe(); } probe();\n")
    const negative = runLint()
    assert.equal(negative.status, 1, negative.stderr || negative.stdout)
    const findings = results(negative)
    for (const relative of surfaces) {
      const row = findings.find(row => path.relative(root, row.filePath) === relative)
      assert.ok(row, `nominal lint must select ${relative}`)
      for (const rule of ["no-debugger", "no-unreachable"]) assert.ok(row.messages.some(message => message.ruleId === rule && message.severity === 2), `${relative}: ${rule}`)
    }
  } finally {
    for (const file of createdFiles) fs.rmSync(file, { force: true })
    for (const dir of createdDirs.reverse()) fs.rmdirSync(dir)
  }
})

test("probe collision refuses without deleting the existing file or leaving earlier probes", () => {
  const relative = "scripts/__lint_probe.js"
  const file = path.join(root, relative)
  const sentinel = "// Existing merchant test file must survive fixture refusal.\n"
  // Establish exclusive ownership before entering cleanup, too.
  fs.writeFileSync(file, sentinel, { flag: "wx" })
  try {
    const childEnv = { ...process.env }
    delete childEnv.NODE_TEST_CONTEXT
    const child = spawnSync(process.execPath, ["--test", "--test-name-pattern=^nominal lint", fileURLToPath(import.meta.url)], { cwd: root, encoding: "utf8", env: childEnv })
    assert.equal(child.status, 1, child.stdout + child.stderr)
    assert.equal(fs.readFileSync(file, "utf8"), sentinel)
    for (const earlier of surfaces.slice(0, surfaces.indexOf(relative))) assert.equal(fs.existsSync(path.join(root, earlier)), false, earlier)
  } finally {
    fs.rmSync(file, { force: true })
  }
})
