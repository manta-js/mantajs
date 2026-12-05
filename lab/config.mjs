import path from "node:path";
import { fileURLToPath } from "node:url";
export const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
export const home = path.join(root, "artifacts/local-lab");
export const plugins = [
  ["@mantajs/core", "b2b-core"],
  ["@b2b/bank-transfer", "bank-transfer"],
  ["@b2b/company-payment-options", "b2b-company-payment-options"],
  ["@mantajs/quotation", "quotation"],
  ["@mantajs/sales-proposals", "sales-proposals"],
];
export const ports = { report: 8400, testDb: 55641, demoDb: 55640 };
export const inputs = [
  "packages",
  "examples",
  "starters",
  "lab",
  "scripts/create-b2b-starter.mjs",
  "scripts/verify-starter-quotes.mjs",
  "apps/demo-storefront/src",
  "apps/demo-storefront/public",
  "apps/demo-storefront/index.html",
  "apps/demo-storefront/tsconfig.json",
  "apps/core-demo/tsconfig.json",
  "package.json",
  "package-lock.json",
];
export const ignored = new Set([
  "node_modules",
  ".medusa",
  ".git",
  "dist",
  ".cache",
  "coverage",
]);
