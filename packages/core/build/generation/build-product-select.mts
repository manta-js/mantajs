import { localizeDraft } from "../../../dashboard/scripts/localize-draft.mts"
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { build as Esbuild } from "esbuild";

// Export the actual native Draft Add items table and variant columns, with a
// persistence-neutral selection contract. Never maintain a second picker UI.
const root = fileURLToPath(new URL("../../../..", import.meta.url));
const require = createRequire(path.join(root, "packages/core/package.json"));
const nativeRoot = path.dirname(require.resolve("@medusajs/draft-order/package.json"));
const nativePath = path.join(nativeRoot, ".medusa/server/src/admin/index.mjs");
const source = await readFile(nativePath, "utf8");
const manifest = JSON.parse(await readFile(path.join(nativeRoot, "package.json"), "utf8"));
if (manifest.version !== "2.23.1" || createHash("sha256").update(source).digest("hex") !== "433e03f88a5c1dade45d904f5317e073e8c2498bf8f8f5042d843964853e2001" || !source.includes("var ExistingItemsForm = ({ orderId, items }) => {") ||
    !source.includes("const columns = useColumns();") || !source.includes("rowSelection: {"))
  throw Error("Native Draft Add items changed; review its selection export");
const { build } = require("esbuild") as { build: typeof Esbuild };
const result = await build({
  absWorkingDir: path.join(root, "packages/core"),
  stdin: {
    contents: `export { NativeProductSelectTable } from ${JSON.stringify(path.join(root, "packages/core/src/admin/commerce/product-select-native.tsx.source"))};`,
    sourcefile: "product-select.ts", resolveDir: root,
  },
  bundle: true, packages: "external", format: "esm", jsx: "automatic", target: "es2022", write: false,
  plugins: [{ name: "native-draft-product-selection", setup(builder) {
    builder.onResolve({ filter: /^native-draft-add-items$/ }, () => ({ path: "@medusajs/draft-order/admin", namespace: "draft-selection" }));
    builder.onLoad({ filter: /.*/, namespace: "draft-selection" }, () => ({
      // Drop the unrelated route/plugin registration tail before tree shaking.
      contents: localizeDraft(source.slice(0, source.indexOf("\nvar CustomItemForm ="))) + '\nexport { DataTable$1 as DraftVariantTable, useColumns as useVariantColumns, useProductVariants, useQueryParams };\n',
      loader: "js", resolveDir: path.dirname(nativePath),
    }));
    builder.onLoad({ filter: /product-select-native\.tsx\.source$/ }, async args => ({ contents: await readFile(args.path, "utf8"), loader: "tsx" }));
  } }],
});
const output = `// Generated from native @medusajs/draft-order 2.23.1 (MIT). Copyright Medusa.\n// Native source SHA256 ${createHash("sha256").update(source).digest("hex")}\n${result.outputFiles[0].text}`;
const destination = path.join(root, "packages/core/src/admin/commerce/product-select-native.js");
if (process.argv.includes("--write")) await writeFile(destination, output);
if (process.argv.includes("--check") && await readFile(destination, "utf8") !== output)
  throw Error("Native product selector is stale");
console.log(JSON.stringify({ nativeVersion: manifest.version, bytes: output.length, sourceSha256: createHash("sha256").update(source).digest("hex") }));
