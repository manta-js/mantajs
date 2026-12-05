import { before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

// Archives are placeholder bytes: these tests cover the generated files and
// the vendor copy, not an installed runtime.
const cli = path.resolve(__dirname, "../../scripts/create-b2b-starter.mjs");
// The generator is an ES module with top-level await, loaded once.
let createStarter: any, profiles: any[], DASHBOARD: [string, string];
before(async () => {
  const generator = await import(pathToFileURL(cli).href);
  ({ createStarter, profiles, DASHBOARD } = generator);
});
const PLUGINS = [
  "@mantajs/core",
  "@b2b/bank-transfer",
  "@b2b/company-payment-options",
  "@mantajs/quotation",
  "@mantajs/sales-proposals",
];
const QUOTE_PLUGINS = PLUGINS.slice(1);

async function workdir() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "b2b-dashboard-"));
  const packs: Record<string, string> = {};
  await fs.mkdir(path.join(dir, "packs"));
  for (const name of [...PLUGINS, DASHBOARD[0]]) {
    const file = path.join(
      dir,
      "packs",
      name.slice(1).replace("/", "-") + "-0.0.0-fixture.tgz",
    );
    await fs.writeFile(file, "fixture " + name);
    packs[name] = file;
  }
  return { dir, packs };
}

async function generated(dir: string) {
  const config = await fs.readFile(path.join(dir, "medusa-config.ts"), "utf8");
  const plugins = JSON.parse(config.match(/plugins:(\[.*\])\}\);/)![1]);
  return {
    config,
    plugins: plugins.map((p: { resolve: string }) => p.resolve),
    pkg: JSON.parse(await fs.readFile(path.join(dir, "package.json"), "utf8")),
    readme: await fs.readFile(path.join(dir, "README.md"), "utf8"),
    vendor: (await fs.readdir(path.join(dir, "vendor"))).sort(),
  };
}

test("the default suite vendors the dashboard and selects it through the admin options only", async () => {
  const { dir, packs } = await workdir();
  try {
    const app = path.join(dir, "company-shop");
    const state = await createStarter("company-shop", app, { packs });
    assert.equal(state.dashboard, true);
    const { config, plugins, pkg, readme, vendor } = await generated(app);
    const archive = path.basename(packs[DASHBOARD[0]]);
    assert.equal(pkg.dependencies[DASHBOARD[0]], "file:vendor/" + archive);
    assert.equal(pkg.dependencies["@medusajs/admin-bundler"], "2.23.1");
    assert.equal(pkg.dependencies["@medusajs/dashboard"], "2.23.1");
    assert.deepEqual(
      await fs.readFile(path.join(app, "vendor", archive)),
      await fs.readFile(packs[DASHBOARD[0]]),
    );
    assert.ok(vendor.includes(archive));
    assert.match(
      config,
      /import \{withB2BDashboard\} from '@mantajs\/dashboard\/config';/,
    );
    assert.match(
      config,
      /admin:withB2BDashboard\(\{disable:process\.env\.STARTER_ADMIN!=='true'\}\),projectConfig:/,
    );
    assert.deepEqual(plugins, ["@mantajs/core"]);
    await assert.rejects(fs.access(path.join(app, "patches")), { code: "ENOENT" });
    assert.equal(pkg.dependencies["patch-package"], undefined);
    assert.equal(pkg.devDependencies?.["patch-package"], undefined);
    assert.equal(pkg.scripts?.postinstall, undefined);
    assert.doesNotMatch(readme, /sans fork de dashboard/);
    assert.match(readme, /@mantajs\/dashboard/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("all five recipes keep their profile and backend plugins, with the dashboard outside plugins", async () => {
  const { dir, packs } = await workdir();
  try {
    assert.equal(profiles.length, 5);
    for (const profile of profiles) {
      const app = path.join(dir, profile.id);
      await createStarter(profile.id, app, {
        packs,
        backendPort: 9900,
        frontPort: 9901,
      });
      const { config, plugins, pkg } = await generated(app);
      assert.deepEqual(
        JSON.parse(await fs.readFile(path.join(app, "starter.json"), "utf8")),
        profile,
      );
      assert.deepEqual(
        plugins,
        profile.quotes ? ["@mantajs/core", ...QUOTE_PLUGINS] : ["@mantajs/core"],
      );
      assert.ok(pkg.dependencies[DASHBOARD[0]], profile.id);
      assert.match(config, /admin:withB2BDashboard\(/);
      // Origins and database guard are unchanged by the dashboard selection.
      assert.match(config, /storeCors:'http:\/\/127\.0\.0\.1:9901'/);
      assert.match(config, /adminCors:'http:\/\/127\.0\.0\.1:9900'/);
      assert.match(
        config,
        new RegExp(`/b2b_starter_${profile.id.replaceAll("-", "_")}'`),
      );
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("dashboard: false keeps the stock native admin generation", async () => {
  const { dir, packs } = await workdir();
  try {
    const app = path.join(dir, "professional-supplier");
    const { [DASHBOARD[0]]: _dashboard, ...pluginPacks } = packs;
    const state = await createStarter("professional-supplier", app, {
      packs: pluginPacks,
      dashboard: false,
    });
    assert.equal(state.dashboard, false);
    const { config, plugins, pkg, readme, vendor } = await generated(app);
    assert.equal(pkg.dependencies[DASHBOARD[0]], undefined);
    assert.equal(pkg.dependencies["@medusajs/admin-bundler"], undefined);
    assert.doesNotMatch(config, /withB2BDashboard|@mantajs\/dashboard/);
    assert.match(
      config,
      /admin:\{disable:process\.env\.STARTER_ADMIN!=='true'\},projectConfig:/,
    );
    assert.deepEqual(plugins, ["@mantajs/core", ...QUOTE_PLUGINS]);
    assert.deepEqual(
      vendor,
      PLUGINS.map((name) => path.basename(packs[name])).sort(),
    );
    assert.match(readme, /sans fork de dashboard/);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("a missing dashboard archive is refused before anything is written", async () => {
  const { dir, packs } = await workdir();
  try {
    const app = path.join(dir, "company-shop");
    const { [DASHBOARD[0]]: _dashboard, ...pluginPacks } = packs;
    await assert.rejects(
      createStarter("company-shop", app, { packs: pluginPacks }),
      /Missing built archive: @mantajs\/dashboard .*--native-admin/,
    );
    await assert.rejects(fs.access(app), { code: "ENOENT" });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("an existing destination is refused and left untouched", async () => {
  const { dir, packs } = await workdir();
  try {
    const app = path.join(dir, "existing");
    await fs.mkdir(app);
    await fs.writeFile(path.join(app, "keep.txt"), "mine");
    await assert.rejects(
      createStarter("company-shop", app, { packs }),
      /Destination must not exist/,
    );
    assert.deepEqual(await fs.readdir(app), ["keep.txt"]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("the command line rejects unknown options without creating the destination", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "b2b-starter-cli-"));
  try {
    const app = path.join(dir, "app");
    const r = spawnSync(
      process.execPath,
      [cli, "company-shop", app, "--native-dashboard"],
      { encoding: "utf8" },
    );
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /Usage: .*\[--native-admin\]/);
    await assert.rejects(fs.access(app), { code: "ENOENT" });
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
