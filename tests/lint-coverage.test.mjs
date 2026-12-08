import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"

const sourceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
// Exercise the published root command and actual configuration in an isolated
// workspace. Probes must never be visible to concurrent source/build/pack tests.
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
const runLint = (cwd) => spawnSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "lint", "--", "--format", "json"], {
  cwd,
  encoding: "utf8",
  // Windows invokes npm through its command script; arguments are fixed here.
  shell: process.platform === "win32",
  maxBuffer: 32 * 1024 * 1024,
})
const results = result => JSON.parse(result.stdout.slice(result.stdout.indexOf("[")))
const relativeFile = (root, file) => path.relative(root, file).split(path.sep).join("/")

function isolatedWorkspace(t) {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "manta-lint-coverage-"))
  // Register before any further operation; this also removes nested directories
  // on setup failure. A killed run can leave only this temporary workspace.
  t.after(() => fs.rmSync(temporary, { recursive: true, force: true }))
  const root = path.join(temporary, "workspace")
  fs.mkdirSync(root)
  for (const relative of ["package.json", "eslint.config.mjs", "packages/core/package.json", "packages/dashboard/package.json"]) {
    const destination = path.join(root, relative)
    fs.mkdirSync(path.dirname(destination), { recursive: true })
    fs.copyFileSync(path.join(sourceRoot, relative), destination)
    assert.deepEqual(fs.readFileSync(destination), fs.readFileSync(path.join(sourceRoot, relative)), `actual repository file: ${relative}`)
  }
  fs.symlinkSync(fs.realpathSync(path.join(sourceRoot, "node_modules")), path.join(root, "node_modules"), process.platform === "win32" ? "junction" : "dir")
  return { temporary, root }
}

test("nominal lint checks isolated valid sources and refuses debugger and unreachable code across source, tests and scripts", (t) => {
  const { temporary, root } = isolatedWorkspace(t)
  // A sibling source tree represents an existing merchant checkout. Its probe
  // name can already exist without a collision or any write by this test.
  const merchantFile = path.join(temporary, "merchant", surfaces[0])
  const sentinel = "// Existing merchant source must remain unchanged.\n"
  fs.mkdirSync(path.dirname(merchantFile), { recursive: true })
  fs.writeFileSync(merchantFile, sentinel, { flag: "wx" })
  for (const relative of surfaces) {
    const file = path.join(root, relative)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, "const value = () => 1; value();\n", { flag: "wx" })
  }
  const positive = runLint(root)
  assert.ifError(positive.error)
  assert.equal(positive.status, 0, positive.stderr || positive.stdout)
  const covered = new Set(results(positive).map(row => relativeFile(root, row.filePath)))
  for (const relative of surfaces) assert.ok(covered.has(relative), `nominal lint must select ${relative}`)
  for (const relative of surfaces) fs.writeFileSync(path.join(root, relative), "function probe() { debugger; return 1; probe(); } probe();\n")
  const negative = runLint(root)
  assert.ifError(negative.error)
  assert.equal(negative.status, 1, negative.stderr || negative.stdout)
  const findings = results(negative)
  for (const relative of surfaces) {
    const row = findings.find(row => relativeFile(root, row.filePath) === relative)
    assert.ok(row, `nominal lint must select ${relative}`)
    for (const rule of ["no-debugger", "no-unreachable"]) assert.ok(row.messages.some(message => message.ruleId === rule && message.severity === 2), `${relative}: ${rule}`)
  }
  assert.equal(fs.readFileSync(merchantFile, "utf8"), sentinel)
})
