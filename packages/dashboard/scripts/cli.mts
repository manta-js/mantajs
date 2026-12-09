#!/usr/bin/env node
// b2b-dashboard <command> [options]
//
//   install [--write] [--ejected <dir>]   select the B2B dashboard in medusa-config
//   eject [--out <dir>]                   copy the sources into the project
//   inventory [--ejected <dir>]           list the dependencies and their versions
//   scan <dir|archive.tgz>                check a tree or a packed archive
//
// Every command runs in the current directory and prints a JSON report.
// Nothing is written without `install --write` or `eject`.

import { dashboardPackage, readJson } from "./tool-data.mts"

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { DEFAULT_EJECT_DIR, PACKAGE_ROOT, eject } from "./eject.mts"
import { install } from "./install.mts"
import { buildInventory } from "./inventory.mts"
import { SCAN_ALLOW, readExcludedHashes, scanArchive, scanTree } from "./license-scope.mts"

const USAGE = `usage: b2b-dashboard install [--write] [--ejected <dir>]
       b2b-dashboard eject [--out <dir>]
       b2b-dashboard inventory [--ejected <dir>]
       b2b-dashboard scan <dir|archive.tgz>`

function parse(argv: string[]) {
  const [command, ...rest] = argv
  const flags: { _: string[]; write?: boolean; ejected?: string; out?: string } = { _: [] }
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    if (arg === "--write") flags.write = true
    else if (arg === "--ejected" || arg === "--out") flags[arg === "--out" ? "out" : "ejected"] = rest[++i]
    else if (arg.startsWith("--")) throw new Error(`unknown option ${arg}`)
    else flags._.push(arg)
  }
  return { command, flags }
}

const print = (value: unknown) => process.stdout.write(JSON.stringify(value, null, 2) + "\n")

export function main(argv: string[], cwd = process.cwd()): number {
  const { command, flags } = parse(argv)
  const packageJson = dashboardPackage(readJson(path.join(PACKAGE_ROOT, "package.json")))

  switch (command) {
    case "install": {
      const report = install({ projectDir: cwd, write: flags.write, ejected: flags.ejected })
      const { diff, ...rest } = report
      print(rest)
      if (diff && !flags.write) {
        process.stdout.write(`\n--- ${path.basename(report.config ?? "medusa-config")} (planned)\n${diff.after}\n`)
        process.stdout.write("\nDry run: nothing was written. Re-run with --write to apply.\n")
      }
      return report.status === "refused" ? 1 : 0
    }
    case "eject": {
      const out = flags.out ?? DEFAULT_EJECT_DIR
      const result = eject({ projectDir: cwd, outDir: out })
      print({ ejected: result.target, files: result.files, blocking: result.inventory.blocking })
      const rel = `./${path.relative(cwd, result.target).split(path.sep).join("/")}`
      process.stdout.write(
        `\nSelect the ejected copy in medusa-config:\n  admin: withB2BDashboard(admin, { ejected: ${JSON.stringify(rel)} })\n`
      )
      return result.inventory.blocking.length ? 1 : 0
    }
    case "inventory": {
      const srcDir = flags.ejected ? path.resolve(cwd, flags.ejected, "src") : path.join(PACKAGE_ROOT, "src")
      const inventory = buildInventory({ projectDir: cwd, packageJson, srcDir })
      print(inventory)
      return inventory.blocking.length ? 1 : 0
    }
    case "scan": {
      const target = path.resolve(cwd, flags._[0] ?? PACKAGE_ROOT)
      const excludedHashes = readExcludedHashes(PACKAGE_ROOT)
      const findings = target.endsWith(".tgz")
        ? scanArchive(target, { excludedHashes, allow: SCAN_ALLOW })
        : scanTree(target, { srcRoot: path.join(target, "src"), excludedHashes, allow: SCAN_ALLOW })
      print({ target, findings })
      return findings.length ? 1 : 0
    }
    default:
      process.stderr.write(USAGE + "\n")
      return command ? 2 : 0
  }
}

const invokedDirectly =
  process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))

if (invokedDirectly) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`b2b-dashboard: ${error instanceof Error ? error.message : String(error)}\n`)
    if (error instanceof Error && "findings" in error) print(error.findings)
    process.exitCode = 1
  }
}
