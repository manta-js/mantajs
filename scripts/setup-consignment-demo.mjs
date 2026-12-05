import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  cp,
  readdir,
  rename,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import ts from "typescript";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const episode = path.join(root, "artifacts/consignment-demo"),
  app = path.join(root, "artifacts/consignment-consumer");
const privateDir = path.join(episode, ".private");
for (const p of [privateDir, app, path.join(episode, "assets/packages")])
  await mkdir(p, { recursive: true });
await mkdir(path.join(episode, "preuves/setup"), { recursive: true });
for (let i = 1; i <= 6; i++)
  await mkdir(path.join(episode, `preuves/increment-0${i}`), {
    recursive: true,
  });
const pgData = path.join(privateDir, "postgres-data"),
  socket = path.join(privateDir, "socket"),
  pgOwnerPath = path.join(privateDir, "postgres-owner.json");
await mkdir(socket, { recursive: true, mode: 0o700 });
async function pgCommand(program, args) {
  const child = spawn(program, args, { stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout.on("data", (c) => (output += c));
  child.stderr.on("data", (c) => (output += c));
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  return { code, output };
}
let pgOwner;
try {
  pgOwner = JSON.parse(await readFile(pgOwnerPath, "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
if (pgOwner) {
  assert.equal(pgOwner.project_root, root);
  assert.equal(pgOwner.uid, process.getuid());
  assert.equal(pgOwner.data_directory, pgData);
} else {
  try {
    await readFile(path.join(pgData, "PG_VERSION"));
    throw new Error("Unowned PostgreSQL cluster; refusing to adopt");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  pgOwner = {
    project_root: root,
    uid: process.getuid(),
    data_directory: pgData,
    port: 55591,
  };
  await writeFile(pgOwnerPath, JSON.stringify(pgOwner), { mode: 0o600 });
  const initialized = await pgCommand("/usr/lib/postgresql/16/bin/initdb", [
    "-D",
    pgData,
    "--username=consignment_demo",
    "--auth-local=trust",
    "--auth-host=trust",
  ]);
  assert.equal(initialized.code, 0, initialized.output);
}
const status = await pgCommand("/usr/lib/postgresql/16/bin/pg_ctl", [
  "-D",
  pgData,
  "status",
]);
if (status.code !== 0) {
  const started = await pgCommand("/usr/lib/postgresql/16/bin/pg_ctl", [
    "-D",
    pgData,
    "-l",
    path.join(privateDir, "postgres.log"),
    "-o",
    `-h 127.0.0.1 -p ${pgOwner.port} -k ${socket} -c max_connections=200`,
    "start",
  ]);
  assert.equal(started.code, 0, started.output);
}
const source = new URL(
  `postgresql://consignment_demo@127.0.0.1:${pgOwner.port}/postgres`,
);
const target = new URL(source);
target.pathname = "/medusa_b2b_consignment_import";
const ownerPath = path.join(privateDir, "runtime.json");
let runtime;
try {
  runtime = JSON.parse(await readFile(ownerPath, "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const admin = new URL(source);
admin.pathname = "/postgres";
const db = new pg.Client({ connectionString: admin.toString() });
await db.connect();
try {
  const exists = (
    await db.query("SELECT 1 FROM pg_database WHERE datname=$1", [
      target.pathname.slice(1),
    ])
  ).rows.length;
  if (exists) {
    assert.ok(
      runtime,
      "Existing database has no target-owned runtime marker; refusing to adopt",
    );
    assert.equal(runtime.project_root, root);
    assert.equal(runtime.database_url, target.toString());
  } else {
    assert.ok(
      !runtime,
      "Runtime marker exists but database is missing; inspect before recreating",
    );
    await db.query('CREATE DATABASE "medusa_b2b_consignment_import"');
  }
  const directory = (
    await db.query("SELECT current_setting('data_directory') dir")
  ).rows[0].dir;
  runtime ??= {
    project_root: root,
    database_name: target.pathname.slice(1),
    database_url: target.toString(),
    data_directory: directory,
    jwt_secret: randomBytes(32).toString("hex"),
    cookie_secret: randomBytes(32).toString("hex"),
  };
  assert.equal(runtime.data_directory, directory);
  await writeFile(ownerPath, JSON.stringify(runtime, null, 2), { mode: 0o600 });
} finally {
  await db.end();
}
const credentials = {
  email: "demo-admin@example.test",
  password: "DemoAdmin!2026",
};
await writeFile(
  path.join(privateDir, "credentials.json"),
  JSON.stringify(credentials),
  { mode: 0o600 },
);
const env = {
  ...process.env,
  DATABASE_URL: runtime.database_url,
  JWT_SECRET: runtime.jwt_secret,
  COOKIE_SECRET: runtime.cookie_secret,
  CONSIGNMENT_ARTIFACT_ROOT: episode,
  NODE_ENV: "development",
  MEDUSA_DISABLE_TELEMETRY: "true",
};
async function run(program, args, cwd, logName) {
  const child = spawn(program, args, {
    cwd,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (c) => (out += c));
  child.stderr.on("data", (c) => (out += c));
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  });
  if (logName)
    await writeFile(path.join(episode, logName), out, { mode: 0o600 });
  assert.equal(
    code,
    0,
    `${program} ${args[0]} failed; see artifacts/consignment-demo/${logName}`,
  );
  return out;
}
const directories = [
  "core",
  "weight-shipping",
  "bank-transfer",
  "b2b-company-payment-options",
  "consignment",
];
const dependencies = {
  "@medusajs/cli": "2.22.1",
  "@medusajs/framework": "2.22.1",
  "@medusajs/medusa": "2.22.1",
  "@medusajs/draft-order": "2.22.1",
  "@medusajs/admin-sdk": "2.22.1",
  "@medusajs/dashboard": "2.22.1",
  "@medusajs/js-sdk": "2.22.1",
  "@tanstack/react-query": "5.64.2",
  react: "18.3.1",
  "react-dom": "18.3.1",
  "react-router-dom": "7.18.2",
  "patch-package": "8.0.1",
};
const packages = [];
for (const directory of directories) {
  const packed = JSON.parse(
    await run(
      "npm",
      [
        "pack",
        "--json",
        "--ignore-scripts",
        "--pack-destination",
        path.join(episode, "assets/packages"),
      ],
      path.join(root, "packages", directory),
      `pack-${directory}.log`,
    ),
  )[0];
  const current = path.join(episode, "assets/packages", packed.filename),
    bytes = await readFile(current),
    sha256 = createHash("sha256").update(bytes).digest("hex");
  const tarball = path.join(
    episode,
    "assets/packages",
    `${directory}-${packed.version}-${sha256.slice(0, 12)}.tgz`,
  );
  await rename(current, tarball);
  dependencies[packed.name] = `file:${path.relative(app, tarball)}`;
  packages.push({
    name: packed.name,
    version: packed.version,
    tarball,
    sha256,
    integrity: packed.integrity,
  });
}
await writeFile(
  path.join(episode, "packages.json"),
  JSON.stringify({ packages }, null, 2),
);
await writeFile(
  path.join(app, "package.json"),
  JSON.stringify(
    {
      name: "medusa-consignment-installed-demo",
      version: "0.0.0",
      private: true,
      dependencies,
    },
    null,
    2,
  ),
);
await run(
  "npm",
  [
    "install",
    "--ignore-scripts",
    "--workspaces=false",
    "--no-audit",
    "--no-fund",
  ],
  app,
  "install.log",
);
await cp(path.join(root, "patches"), path.join(app, "patches"), {
  recursive: true,
});
await run(
  process.execPath,
  [path.join(app, "node_modules/patch-package/index.js")],
  app,
  "patch.log",
);
const config = `const {defineConfig}=require('@medusajs/framework/utils');
module.exports=defineConfig({admin:{disable:false},projectConfig:{databaseUrl:process.env.DATABASE_URL,cookieOptions:{secure:false,sameSite:'lax',httpOnly:true},http:{jwtSecret:process.env.JWT_SECRET,cookieSecret:process.env.COOKIE_SECRET,storeCors:'',adminCors:'',authCors:''}},plugins:${JSON.stringify(packages.map((p) => ({ resolve: p.name, options: {} })))},modules:[{resolve:'@medusajs/medusa/payment',options:{providers:[{resolve:'@b2b/bank-transfer/providers/bank-transfer',id:'bank',options:{instructions:'Synthetic merchant bank; no real transfers',context_secret:process.env.JWT_SECRET}}]}},{resolve:'@medusajs/medusa/fulfillment',dependencies:['query','weight_shipping'],options:{providers:[{resolve:'@medusajs/medusa/fulfillment-manual',id:'manual'},{resolve:'@b2b/weight-shipping/providers/weight-shipping',id:'weight'}]}}]});\n`;
await writeFile(path.join(app, "medusa-config.js"), config);
await writeFile(
  path.join(app, "tsconfig.json"),
  JSON.stringify(
    {
      compilerOptions: {
        target: "ES2021",
        allowJs: true,
        checkJs: false,
        module: "Node16",
        moduleResolution: "Node16",
        esModuleInterop: true,
        skipLibCheck: true,
        outDir: ".medusa/server",
        rootDir: ".",
      },
      exclude: ["node_modules", ".medusa"],
    },
    null,
    2,
  ),
);
await mkdir(path.join(app, "src/scripts"), { recursive: true });
for (const file of await readdir(
  path.join(root, "apps/consignment-demo/src/scripts"),
)) {
  if (!file.endsWith(".ts")) continue;
  const content = await readFile(
    path.join(root, "apps/consignment-demo/src/scripts", file),
    "utf8",
  );
  const result = ts.transpileModule(content, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2021,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  });
  await writeFile(
    path.join(app, "src/scripts", file.replace(/\.ts$/, ".js")),
    result.outputText,
  );
}
const cli = path.join(app, "node_modules/@medusajs/cli/cli.js");
await run(process.execPath, [cli, "db:migrate"], app, "migrations.log");
await run(
  process.execPath,
  [
    cli,
    "exec",
    "./node_modules/@b2b/consignment/.medusa/server/src/scripts/install-constraints.js",
  ],
  app,
  "constraints.log",
);
try {
  await readFile(path.join(app, ".fixture.json"));
  console.log(
    "Existing isolated fixture retained; seed not replayed over operational stock.",
  );
} catch (e) {
  if (e.code !== "ENOENT") throw e;
  await run(
    process.execPath,
    [cli, "exec", "./src/scripts/seed.js"],
    app,
    "seed.log",
  );
}
await run(process.execPath, [cli, "build"], app, "build.log");
console.log(
  "Prepared six installed plugin tarballs, target-owned isolated database and native Admin on port9115. Start with npm run start:consignment.",
);
