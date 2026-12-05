import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { realpath } from "node:fs/promises";
import { resolve, dirname, sep } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const consumer = process.env.B2B_EXTENSIONS_CONSUMER_DIR;
const requireFrom = createRequire(resolve(consumer || root, "package.json"));
const packagePath = await realpath(
  requireFrom.resolve("@mantajs/core/package.json"),
);
if (consumer)
  assert.ok(
    packagePath.startsWith(resolve(consumer, "node_modules") + sep),
    "Core must resolve from the installed consumer rather than workspace source",
  );
const workflows = requireFrom("@mantajs/core/workflows");
const steps = requireFrom("@mantajs/core/steps");
for (const name of [
  "requireCompany",
  "requireCart",
  "selectCompanyCarts",
  "selectCompanyOrders",
  "readCompanyOrder",
  "requireCompanyOrder",
])
  assert.equal(
    typeof workflows[name],
    "function",
    `Public workflow helper ${name}`,
  );
assert.equal(typeof steps.getCart, "function", "Public step helper getCart");
console.log(
  `PASS public export smoke (${consumer ? "installed consumer" : "workspace compiled package"})`,
);
const child = spawn(
  process.execPath,
  ["--import", "tsx", "--test", "packages/core/tests/extensions.test.ts"],
  { cwd: root, stdio: "inherit" },
);
const code = await new Promise((done, reject) => {
  child.on("error", reject);
  child.on("exit", done);
});
assert.equal(code, 0, "Extension predicate tests");
const sources = [
  "./examples/b2b-private-carts/src/middlewares.ts",
  "./examples/b2b-own-orders/src/middlewares.ts",
  "./examples/b2b-departments/src/middlewares.ts",
  "./examples/b2b-departments/src/workflows/create-department-cart.ts",
  "./examples/b2b-departments/src/links/department-company.ts",
  "./examples/b2b-departments/src/links/member-buyer.ts",
  "./examples/b2b-departments/src/links/cart-context.ts",
];
const composition = spawn(
  process.execPath,
  [
    "--import",
    "tsx",
    "--eval",
    `Promise.all(${JSON.stringify(sources)}.map(source=>import(source))).then(()=>console.log("PASS extension middleware, module links and native workflow compositions load"))`,
  ],
  { cwd: root, stdio: "inherit" },
);
const compositionCode = await new Promise((done, reject) => {
  composition.on("error", reject);
  composition.on("exit", done);
});
assert.equal(compositionCode, 0, "Source composition smoke");
console.log(
  "Scope: public-export loading plus workspace extension decisions/composition only; no HTTP, database, migration, checkout or full consumer integration was executed.",
);
