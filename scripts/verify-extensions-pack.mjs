// Offline check of the packed `@mantajs/core/extensions` contract (no registry, no install):
// pack Core, extract the tarball into a throwaway consumer, link the repository's
// already-installed peers read-only, then resolve the public subpath through the
// package `exports` at runtime and with tsc (Node16 resolution).
// Usage: node scripts/verify-extensions-pack.mjs [path/to/b2b-core.tgz]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const core = path.join(root, "packages/core");
const work = mkdtempSync(path.join(process.env.TMPDIR || tmpdir(), "b2b-ext-pack-"));
let tarball = process.argv[2] && path.resolve(process.argv[2]);
if (!tarball) {
  const [packed] = JSON.parse(
    execFileSync(
      "npm",
      ["pack", "--json", "--ignore-scripts", "--offline", "--pack-destination", work],
      { cwd: core, encoding: "utf8" },
    ),
  );
  tarball = path.join(work, packed.filename);
}

const consumer = path.join(work, "consumer");
const target = path.join(consumer, "node_modules/@mantajs/core");
mkdirSync(target, { recursive: true });
execFileSync("tar", ["-xzf", tarball, "-C", target, "--strip-components=1"]);
// Peers come from the repository install, linked (never copied or modified).
for (const scope of ["@medusajs", "@mikro-orm", "awilix", "typescript", "@types"]) {
  const from = path.join(root, "node_modules", scope);
  if (existsSync(from))
    symlinkSync(from, path.join(consumer, "node_modules", scope), "dir");
}
writeFileSync(
  path.join(consumer, "package.json"),
  JSON.stringify({ name: "ext-consumer", private: true, version: "0.0.0" }),
);

const manifest = JSON.parse(readFileSync(path.join(target, "package.json"), "utf8"));
assert.equal(
  manifest.exports["./extensions"],
  "./.medusa/server/src/extensions/index.js",
);
for (const file of ["index.js", "index.d.ts", "types.d.ts", "events.d.ts", "registry.d.ts"])
  assert.ok(
    existsSync(path.join(target, ".medusa/server/src/extensions", file)),
    `tarball ships extensions/${file}`,
  );
assert.match(
  readFileSync(path.join(target, "docs/extensions.md"), "utf8"),
  /## Contrat d'extension `@mantajs\/core\/extensions`/,
);

// Runtime: public subpath only.
const requireConsumer = createRequire(path.join(consumer, "package.json"));
const resolved = requireConsumer.resolve("@mantajs/core/extensions");
assert.ok(resolved.startsWith(target + path.sep), resolved);
const ext = requireConsumer("@mantajs/core/extensions");
for (const name of [
  "B2BEvents",
  "B2B_EVENT_SCHEMA_VERSION",
  "B2B_UNKNOWN_SYSTEM_ACTOR",
  "B2BExtensionRegistry",
  "B2B_RESERVED_CONTEXT_KEYS",
  "registerB2BExtension",
])
  assert.ok(name in ext, `export ${name}`);
assert.equal(ext.B2BEvents.ORDER_PLACED, "b2b.order.placed");
const registry = new ext.B2BExtensionRegistry();
registry.register({
  id: "consumer.refuse",
  validatePurchase: () => {
    throw new Error("nope");
  },
});
registry.register({
  id: "consumer.tier",
  commercial_keys: ["consumer_tier"],
  commercialContext: (i) => (i.company_id ? { consumer_tier: "gold" } : {}),
});
await assert.rejects(
  registry.validatePurchase({ schema_version: 1 }, { container: {} }),
  /Refused by extension "consumer\.refuse": nope/,
);
assert.deepEqual(
  await registry.commercialContext(
    { schema_version: 1, target: "promotion", commerce_type: "b2c", company_id: null, company_group_ids: [], customer_id: "c" },
    { container: {} },
  ),
  {},
);
assert.throws(
  () => registry.register({ id: "consumer.bad", commercial_keys: ["company_id"] }),
  /reserved/,
);

// Types: a consumer file importing only the public subpath compiles.
writeFileSync(
  path.join(consumer, "ext.ts"),
  `import { B2BEvents, type B2BExtension, type B2BEventPayloads } from "@mantajs/core/extensions";
export const e: B2BExtension = { id: "c.x", commercial_keys: ["c_tier"], commercialContext: i => i.company_id ? { c_tier: "a" } : undefined };
export const n: keyof B2BEventPayloads = B2BEvents.BUYER_GRANTED;
`,
);
execFileSync(
  process.execPath,
  [
    path.join(root, "node_modules/typescript/bin/tsc"),
    "--noEmit",
    "--strict",
    "--skipLibCheck",
    "--module",
    "node16",
    "--moduleResolution",
    "node16",
    "--target",
    "es2021",
    "ext.ts",
  ],
  { cwd: consumer, stdio: "inherit" },
);
console.log(
  `OK @mantajs/core/extensions from ${path.basename(tarball)} (${readdirSync(path.join(target, ".medusa/server/src/extensions")).length} files); no install, no registry.`,
);
