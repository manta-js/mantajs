import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import { CustomDBMigrator } from "@medusajs/framework/utils";
import { Migration } from "@medusajs/framework/mikro-orm/migrations";

const require = createRequire(import.meta.url);
test("Medusa CustomDBMigrator constructs the actual CJS union migration and dispatches up/down", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "manta-union-migration-"));
  const compiled = path.join(dir, "Migration20261211120000.cjs");
  try {
    await build({
      entryPoints: [fileURLToPath(new URL("../src/modules/b2b-core/migrations/Migration20261211120000.ts", import.meta.url))],
      outfile: compiled, bundle: true, format: "cjs", platform: "node", target: "node22",
      plugins: [{ name: "native-migration-base", setup(builder) {
        builder.onResolve({ filter: /^@medusajs\/framework\/mikro-orm\/migrations$/ }, args => ({ path: require.resolve(args.path), external: true }));
      } }],
    });
    const exported: Record<string, unknown> = require(compiled);
    assert.deepEqual(Object.keys(exported), ["Migration20261211120000"]);
    const invoked: string[] = [];
    const context = {
      driver: {}, config: { options: {} }, storage: { getMigrationName: (name: string) => name },
      runner: { run: async (instance: Migration, method: "up" | "down") => {
        assert.ok(instance instanceof Migration, "native loader must construct the real migration class");
        await instance[method]();
        assert.ok(instance.getQueries().length > 0);
        invoked.push(method);
      } },
    };
    const handler = CustomDBMigrator.prototype.resolve.call(context as unknown as CustomDBMigrator, { path: compiled, name: "Migration20261211120000" });
    await handler.up(); await handler.down();
    assert.deepEqual(invoked, ["up", "down"]);
  } finally { stop(); await rm(dir, { recursive: true, force: true }); }
});
