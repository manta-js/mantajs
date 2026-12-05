import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { root, home, plugins } from "./config.mjs";
import { exists, json, readJson, runCommand } from "./engine.mjs";
export async function linkRuntime(
  app,
  cache,
  { sources = null, packs = null } = {},
) {
  const nm = path.join(app, "node_modules");
  await fs.mkdir(nm, { recursive: true });
  for (const name of await fs.readdir(path.join(cache, "node_modules"))) {
    if (name === "@b2b") continue;
    const target = path.join(nm, name);
    if (!(await exists(target)))
      await fs.symlink(path.join(cache, "node_modules", name), target, "dir");
  }
  await fs.mkdir(path.join(nm, "@b2b"), { recursive: true });
  for (const [name, dir] of plugins) {
    const target = path.join(nm, ...name.split("/"));
    if (sources) {
      await fs
        .symlink(path.join(sources, "packages", dir), target, "dir")
        .catch((e) => {
          if (e.code !== "EEXIST") throw e;
        });
    } else if (packs?.[name]) {
      await fs.mkdir(target, { recursive: true });
      await runCommand(
        "tar",
        ["-xzf", packs[name], "-C", target, "--strip-components=1"],
        { cwd: app, log: path.join(app, "install-archives.log") },
      );
    }
  }
}
export async function nativeRuntime(snapshot) {
  const lock = await readJson(path.join(snapshot, "package-lock.json"));
  const deps = {};
  for (const [, dir] of plugins) {
    const pkg = await readJson(
      path.join(snapshot, "packages", dir, "package.json"),
    );
    for (const [name, version] of Object.entries({
      ...pkg.devDependencies,
      ...pkg.peerDependencies,
    })) {
      if (name.startsWith("@b2b/")) continue;
      deps[name] = lock.packages?.["node_modules/" + name]?.version || version;
    }
  }
  const rootPackage = await readJson(path.join(snapshot, "package.json"));
  for (const name of [
    "typescript",
    "tsx",
    "patch-package",
    "@medusajs/draft-order",
  ]) {
    deps[name] =
      lock.packages?.["node_modules/" + name]?.version ||
      rootPackage.devDependencies[name];
  }
  if (deps["@medusajs/medusa"] !== "2.22.5")
    throw Error(
      "This laboratory currently qualifies Medusa 2.22.5; update the native version contract explicitly",
    );
  const patchDir = path.join(snapshot, "packages/core/compat");
  const h = createHash("sha256")
    .update(JSON.stringify(deps))
    .update(process.version);
  for (const f of (await fs.readdir(patchDir))
    .filter((f) => f.endsWith(".patch"))
    .sort())
    h.update(await fs.readFile(path.join(patchDir, f)));
  const key = h.digest("hex").slice(0, 16),
    cache = path.join(home, "native", key);
  await fs.mkdir(cache, { recursive: true });
  if (!(await exists(path.join(cache, "ready.json")))) {
    await json(path.join(cache, "package.json"), {
      name: "b2b-lab-native-runtime",
      version: "0.0.0",
      private: true,
      dependencies: deps,
    });
    await runCommand(
      "npm",
      [
        "install",
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        "--workspaces=false",
      ],
      { cwd: cache, log: path.join(cache, "install.log"), timeout: 900000 },
    );
    await fs.cp(patchDir, path.join(cache, "patches"), { recursive: true });
    await runCommand(
      process.execPath,
      [path.join(cache, "node_modules/patch-package/index.js")],
      { cwd: cache, log: path.join(cache, "patch.log") },
    );
    await json(path.join(cache, "ready.json"), {
      key,
      node: process.version,
      dependencies: deps,
    });
  }
  return cache;
}
export async function compileAndPack(snapshot, cache, run) {
  const packs = {};
  const manifest = [];
  await linkRuntime(snapshot, cache, { sources: snapshot });
  await fs.mkdir(path.join(run, "packs"));
  for (const [name, dir] of plugins) {
    const app = path.join(snapshot, "packages", dir);
    await linkRuntime(app, cache, { sources: snapshot });
    const log = path.join(run, "logs", "build-" + dir + ".log");
    await runCommand("npm", ["run", "build"], { cwd: app, log });
    const output = await fs.readFile(log, "utf8");
    if (/completed with errors|error TS\d+/.test(output))
      throw Error("Compilation errors: " + dir);
    const tests = (
      await fs.readdir(path.join(app, "tests")).catch(() => [])
    ).filter((f) => f.endsWith(".test.ts"));
    if (tests.length)
      await runCommand(
        process.execPath,
        [
          path.join(cache, "node_modules/tsx/dist/cli.mjs"),
          "--test",
          "--test-concurrency=1",
          ...tests.map((t) => path.join(app, "tests", t)),
        ],
        { cwd: app, log: path.join(run, "logs", "unit-" + dir + ".log") },
      );
    await runCommand(
      "npm",
      [
        "pack",
        "--ignore-scripts",
        "--json",
        "--pack-destination",
        path.join(run, "packs"),
      ],
      { cwd: app, log: path.join(run, "logs", "pack-" + dir + ".log") },
    );
    const pkg = await readJson(path.join(app, "package.json"));
    const filename =
      name.replace("@", "").replace("/", "-") + "-" + pkg.version + ".tgz";
    const file = path.join(run, "packs", filename);
    const sha256 = createHash("sha256")
      .update(await fs.readFile(file))
      .digest("hex");
    packs[name] = file;
    manifest.push({ name, version: pkg.version, sha256 });
  }
  await json(path.join(run, "packs/manifest.json"), manifest);
  return { packs, manifest };
}
export async function application(
  snapshot,
  cache,
  run,
  profile,
  packs,
  cluster,
  { fresh = true, demo = false, destination = null, fixture = null } = {},
) {
  const { database } = await import("./postgres.mjs");
  const { freePort } = await import("./engine.mjs");
  const backendPort = await freePort(),
    frontPort = await freePort();
  const { createStarter } = await import(
    pathToFileURL(path.join(snapshot, "scripts/create-b2b-starter.mjs"))
  );
  const app =
    destination ||
    path.join(
      demo ? path.join(home, "demos") : path.join(run, "apps"),
      profile.id,
    );
  if (await exists(app)) throw Error("Application already exists: " + app);
  // The lab qualifies the backend plugins with the admin disabled; its
  // snapshot excludes dist/, so it keeps the native admin explicitly.
  const state = await createStarter(profile.id, app, {
    packs,
    backendPort,
    frontPort,
    dashboard: false,
  });
  const pkg = await readJson(path.join(app, "package.json"));
  const allowed = Object.fromEntries(
    Object.keys(pkg.dependencies)
      .filter((n) => n.startsWith("@b2b/"))
      .map((n) => [n, packs[n]]),
  );
  await linkRuntime(app, cache, { packs: allowed });
  const url = await database(cluster, profile.id, { fresh });
  const env = (await fs.readFile(path.join(app, ".env"), "utf8")).replace(
    /^DATABASE_URL=.*$/m,
    "DATABASE_URL=" + url,
  );
  await fs.writeFile(path.join(app, ".env"), env, { mode: 0o600 });
  if (fixture) await fs.copyFile(fixture, path.join(app, ".demo.json"));
  const log = path.join(run, "logs", profile.id + "-setup.log");
  await runCommand(
    process.execPath,
    [path.join(cache, "node_modules/@medusajs/cli/cli.js"), "db:migrate"],
    { cwd: app, log },
  );
  await runCommand(
    process.execPath,
    [
      path.join(cache, "node_modules/@medusajs/cli/cli.js"),
      "exec",
      "./src/scripts/seed.ts",
    ],
    { cwd: app, log },
  );
  return { ...state, cache, profile: profile.id, source: run };
}
