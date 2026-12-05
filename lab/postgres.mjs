import fs from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import { home, ports } from "./config.mjs";
import { exists, json, readJson, runCommand } from "./engine.mjs";
const bin = "/usr/lib/postgresql/16/bin";
export async function postgres(mode) {
  if (!["test", "demo"].includes(mode)) throw Error("Invalid cluster mode");
  const base = path.join(home, "postgres-" + mode),
    data = path.join(base, "data");
  await fs.mkdir(base, { recursive: true, mode: 0o700 });
  const marker = path.join(base, "owner.json");
  if (await exists(data)) {
    const owner = await readJson(marker);
    if (owner?.owner !== "b2b-local-lab" || owner.mode !== mode)
      throw Error("Refusing unowned PostgreSQL data");
  }
  await json(marker, { owner: "b2b-local-lab", mode });
  const port = mode === "test" ? ports.testDb : ports.demoDb;
  if (!(await exists(path.join(data, "PG_VERSION"))))
    await runCommand(
      path.join(bin, "initdb"),
      [
        "-D",
        data,
        "-U",
        "lab",
        "--auth=trust",
        "--encoding=UTF8",
        "--no-locale",
      ],
      { cwd: home, log: path.join(base, "setup.log") },
    );
  const pid = await fs
    .readFile(path.join(data, "postmaster.pid"), "utf8")
    .catch(() => "");
  let running = false;
  if (pid) {
    try {
      process.kill(Number(pid.split("\n")[0]), 0);
      running = true;
    } catch {}
  }
  if (!running)
    await runCommand(
      path.join(bin, "pg_ctl"),
      [
        "-D",
        data,
        "-l",
        path.join(base, "postgres.log"),
        "-o",
        `-h 127.0.0.1 -p ${port} -k ${base}`,
        "-w",
        "start",
      ],
      { cwd: home, log: path.join(base, "setup.log"), timeout: 30000 },
    );
  const connection = `postgres://lab@127.0.0.1:${port}/postgres`;
  const c = new Client({ connectionString: connection });
  await c.connect();
  try {
    const r = await c.query("show data_directory");
    if (path.resolve(r.rows[0].data_directory) !== data)
      throw Error("Port belongs to another PostgreSQL cluster");
  } finally {
    await c.end();
  }
  return { connection, port, mode, data };
}
export function databaseName(profile) {
  if (!/^[a-z-]+$/.test(profile)) throw Error("Invalid profile");
  return "b2b_starter_" + profile.replaceAll("-", "_");
}
export async function database(
  cluster,
  profile,
  { fresh = false, drop = false } = {},
) {
  const marker = await readJson(
    path.join(path.dirname(cluster.data), "owner.json"),
  );
  if (marker?.owner !== "b2b-local-lab" || marker.mode !== cluster.mode)
    throw Error("Unowned cluster");
  if ((fresh || drop) && cluster.mode !== "test")
    throw Error("Automatic reset is reserved for disposable test databases");
  const name = databaseName(profile);
  const c = new Client({ connectionString: cluster.connection });
  await c.connect();
  try {
    const r = await c.query("show data_directory");
    if (path.resolve(r.rows[0].data_directory) !== cluster.data)
      throw Error("Database owner mismatch");
    if (fresh || drop)
      await c.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    if (!drop) {
      const found = await c.query(
        "select 1 from pg_database where datname=$1",
        [name],
      );
      if (!found.rowCount) await c.query(`CREATE DATABASE "${name}"`);
    }
  } finally {
    await c.end();
  }
  return `postgres://lab@127.0.0.1:${cluster.port}/${name}`;
}
