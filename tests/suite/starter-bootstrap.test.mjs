import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, readdir, mkdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createStarter, profiles } from "../../scripts/create-b2b-starter.mjs";

for (const profile of profiles) {
  test(`${profile.id} generates strict compiler settings and native CLI dependencies with either admin`, async () => {
    const temporary = await mkdtemp(
      path.join(os.tmpdir(), "MEDUSA_STARTER_BOOTSTRAP_"),
    );
    try {
      const archives = path.join(temporary, "PACKS");
      await mkdir(archives);
      const names = [
        "core",
        "bank-transfer",
        "company-payment-options",
        "proposition-management",
        "quotation",
        "sales-proposals",
        "dashboard",
      ];
      const packs = {};
      // Transport stubs suffice for this manifest test. Real archive installation
      // and native CLI execution are separate integration gates.
      for (const name of names) {
        const file = path.join(archives, `${name}.tgz`);
        await writeFile(file, "manifest transport stub");
        packs[`${["core", "dashboard"].includes(name) ? "@mantajs" : "@b2b"}/${name}`] = file;
      }
      const template = JSON.parse(
        await readFile(new URL("../../apps/core-demo/tsconfig.json", import.meta.url), "utf8"),
      );
      for (const dashboard of [true, false]) {
        const destination = path.join(temporary, profile.id + (dashboard ? "-dashboard" : "-native"));
        await createStarter(profile.id, destination, { packs, dashboard });
        const manifest = JSON.parse(
          await readFile(path.join(destination, "package.json"), "utf8"),
        );
        const config = JSON.parse(
          await readFile(path.join(destination, "tsconfig.json"), "utf8"),
        );
        assert.equal(config.compilerOptions.strict, true, "Every generated backend must enable strict checking");
        assert.deepEqual(config.compilerOptions, { ...template.compilerOptions, strict: true }, "All other backend compiler options must be preserved");
        assert.deepEqual(config.exclude, [...template.exclude, "storefront"], "Existing exclusions and generated storefront exclusion must be preserved");
        assert.equal(manifest.dependencies["@mantajs/dashboard"], dashboard ? "file:vendor/dashboard.tgz" : undefined);
        assert.equal(manifest.dependencies["@medusajs/admin-bundler"], dashboard ? "2.23.1" : undefined);
        assert.equal((await readdir(path.join(destination, "vendor"))).includes("dashboard.tgz"), dashboard);
        const medusaConfig = await readFile(path.join(destination, "medusa-config.ts"), "utf8");
        assert.equal(medusaConfig.includes("withB2BDashboard"), dashboard);
        assert.equal(
          config["ts-node"].swc,
          true,
          "The generated compiler configuration requests SWC",
        );
        assert.equal(
          manifest.devDependencies?.["ts-node"],
          "10.9.2",
          "Native CLI must resolve its TypeScript loader in a standalone app",
        );
        assert.equal(
          manifest.devDependencies?.["@swc/core"],
          "1.16.22",
          "The requested SWC compiler must be installed explicitly",
        );
        assert.equal(manifest.devDependencies["esbuild"], "0.28.2", "Native Vite8 optional peer must resolve a compatible installed esbuild");
        assert.equal(manifest.dependencies["typescript"], "6.0.3", "Native UI cva optional peer requires installed TypeScript >=6");
        assert.equal(manifest.dependencies["@medusajs/cli"], "2.23.1");
      }
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  });
}
