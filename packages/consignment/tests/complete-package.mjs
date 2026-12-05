import assert from "node:assert/strict";
import { readFile, readdir, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  root,
  app,
  episode,
  api,
} from "../../../tests/consignment/environment.mjs";
const manifest = JSON.parse(
  await readFile(path.join(episode, "packages.json"), "utf8"),
);
assert.equal(manifest.packages.length, 6);
for (const pkg of manifest.packages) {
  const installed = path.join(app, "node_modules", pkg.name);
  assert.equal(await realpath(installed), installed);
  const archive = await readFile(pkg.tarball);
  assert.equal(createHash("sha256").update(archive).digest("hex"), pkg.sha256);
  const actual = JSON.parse(
    await readFile(path.join(installed, "package.json"), "utf8"),
  );
  assert.equal(actual.version, pkg.version);
}
const installed = path.join(app, "node_modules/@b2b/consignment");
let files = 0;
async function compare(dir) {
  for (const entry of await readdir(
    path.join(root, "packages/consignment", dir),
    { withFileTypes: true },
  )) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) await compare(rel);
    else {
      assert.deepEqual(
        await readFile(path.join(installed, rel)),
        await readFile(path.join(root, "packages/consignment", rel)),
        rel,
      );
      files++;
    }
  }
}
await compare(".medusa/server");
const request = await api();
for (const route of [
  "/admin/consignment/stores",
  "/admin/b2b/companies",
  "/admin/bank-transfer-settings",
  "/admin/b2b/payment-catalog",
  "/admin/b2b/quote-settings",
  "/admin/weight-shipping/rate-cards",
]) {
  const r = await request(route);
  assert.equal(r.status, 200, route + JSON.stringify(r));
}
await writeFile(
  path.join(episode, "installed-verification.json"),
  JSON.stringify(
    {
      packages: manifest.packages.map((p) => ({
        name: p.name,
        version: p.version,
      })),
      compiled_files_equal: files,
      all_six_routes: true,
    },
    null,
    2,
  ),
);
console.log(
  `PASS six real tarball installations; ${files} Consignment runtime files match and all six plugin APIs respond`,
);
