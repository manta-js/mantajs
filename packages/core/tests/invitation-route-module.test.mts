import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
const require = createRequire(import.meta.url);
const temporary = await mkdtemp(path.join(tmpdir(), "core-invitation-routes-"));
// Exercise the real pinned SDK route parser rather than inventing a nested
// React parent (which concealed the production sibling-route failure).
const sdkFile = require.resolve("@medusajs/admin-vite-plugin").replace(/index\.js$/, "index.mjs");
const sdkSource = await readFile(sdkFile, "utf8");
await symlink(fileURLToPath(new URL("../../../node_modules", import.meta.url)), path.join(temporary, "node_modules"), "dir");
await writeFile(path.join(temporary, "native-routes.mjs"), sdkSource + "\nexport { getRouteResults as nativeRouteResults };\n");
const { nativeRouteResults } = await import(pathToFileURL(path.join(temporary, "native-routes.mjs")).href);
const directory = fileURLToPath(new URL("../src/admin/routes/b2b/invitations/", import.meta.url));
async function pages(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  return (await Promise.all(entries.map(entry => entry.isDirectory() ? pages(path.join(dir, entry.name)) : entry.name === "page.tsx" ? [path.join(dir, entry.name)] : []))).flat();
}
test("native SDK attaches invitation detail/create as parallel drawers under the list controller", async () => {
  try {
    const files = (await pages(directory)).sort((a, b) => a.split(path.sep).length - b.split(path.sep).length || a.localeCompare(b));
    const routes = await nativeRouteResults(files);
    const parent = routes.find((entry: any) => entry.route.path === "/b2b/invitations")?.route;
    assert.ok(parent);
    assert.deepEqual(parent.children?.map((child: any) => child.path).sort(), ["/b2b/invitations/:id", "/b2b/invitations/create"], "drawers must inherit the list Outlet controller and transient receipt");
    assert.equal(routes.length, 1, "no sibling route can mount a drawer without its controller");
  } finally { await rm(temporary, { recursive: true, force: true }); }
});
