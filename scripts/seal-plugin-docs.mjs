import { createHash } from "node:crypto"
import { lstat, readFile, readdir, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const args = process.argv.slice(2)
const option = (name) => args[args.indexOf(name) + 1]
const runtimeSource = option("--runtime-source")
const medusaVersion = option("--medusa-version")
if (!args.includes("--runtime-source") || !/^[a-f0-9]{40}$/.test(runtimeSource ?? "")
  || !args.includes("--medusa-version") || !/^\d+\.\d+\.\d+$/.test(medusaVersion ?? "")) {
  throw new Error("Provide --runtime-source <full commit> --medusa-version <exact version>")
}
const requested = args.includes("--packages") ? option("--packages").split(",") : ["@mantajs/b2b-core", "@mantajs/b2b-dashboard"]
async function filesIn(folder, relative = "docs") {
  const files = []
  for (const entry of await readdir(path.join(folder, relative), { withFileTypes: true })) {
    const name = path.posix.join(relative, entry.name)
    if (entry.isSymbolicLink()) throw new Error("Documentation must use portable regular files: " + name)
    if (entry.isDirectory()) files.push(...await filesIn(folder, name))
    else if (entry.isFile() && name !== "docs/release-manifest.json") files.push(name)
  }
  return files
}
const found = new Set()
for (const entry of await readdir(path.join(root, "packages"), { withFileTypes: true })) {
  if (!entry.isDirectory()) continue
  const folder = path.join(root, "packages", entry.name)
  const pkg = JSON.parse(await readFile(path.join(folder, "package.json"), "utf8"))
  if (!requested.includes(pkg.name)) continue
  found.add(pkg.name)
  const manifest = JSON.parse(await readFile(path.join(folder, "docs/manifest.json"), "utf8"))
  if (manifest.version !== 1) throw new Error("Unsupported coverage manifest for " + pkg.name)
  for (const file of Object.values(manifest.sections)) {
    if (typeof file !== "string" || !/^docs\/[a-zA-Z0-9_./-]+\.md$/.test(file) || file.split("/").includes("..")) {
      throw new Error("Invalid documentation section path")
    }
    await readFile(path.join(folder, file))
  }
  const files = await filesIn(folder)
  for (const file of ["README.md", "AGENTS.md", "llms.txt", "LICENSE", "NOTICE.md"]) {
    try {
      if (!(await lstat(path.join(folder, file))).isFile()) throw new Error("Regular file required: " + file)
      files.push(file)
    } catch (error) {
      if (error.code !== "ENOENT" || ["README.md", "AGENTS.md", "llms.txt"].includes(file)) throw error
    }
  }
  const hashes = {}
  for (const file of files.sort()) hashes[file] = createHash("sha256").update(await readFile(path.join(folder, file))).digest("hex")
  const release = {
    schemaVersion: 1, package: pkg.name, version: pkg.version, docsRevision: 1,
    runtimeSource, medusaVersion, docsUrl: null,
    distribution: "Release candidate; registry publication is not asserted",
    qualification: "Consult the delivery receipt for the exact archive and tested composition",
    files: hashes,
  }
  await writeFile(path.join(folder, "docs/release-manifest.json"), JSON.stringify(release, null, 2) + "\n")
  process.stdout.write(`${pkg.name}@${pkg.version}: ${files.length} files sealed\n`)
}
for (const name of requested) if (!found.has(name)) throw new Error("Unknown documented package: " + name)
