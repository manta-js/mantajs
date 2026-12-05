import assert from "node:assert/strict";
import {
  readFile,
  writeFile,
  mkdir,
  readdir,
  symlink,
  unlink,
  realpath,
  open,
} from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import net from "node:net";
const root = path.resolve(import.meta.dirname, ".."),
  out = path.join(root, "artifacts/b2b-core-v2/extension-http");
const consumer = path.join(root, "artifacts/consumer-v2"),
  req = createRequire(path.join(consumer, "package.json"));
const ts = createRequire(path.join(root, "package.json"))("typescript");
const installed = await realpath(req.resolve("@mantajs/core/package.json"));
assert.ok(installed.startsWith(consumer + "/node_modules/"));
process.loadEnvFile(path.join(root, "apps/core-demo/.env"));
const db = new URL(process.env.DATABASE_URL);
assert.ok(
  ["localhost", "127.0.0.1"].includes(db.hostname) &&
    db.pathname === "/medusa_b2b_core_demo",
);
const fixture = JSON.parse(
  await readFile(path.join(root, "apps/core-demo/.demo.json"), "utf8"),
);
await mkdir(out, { recursive: true });
const trace = [],
  receipt = {
    installed,
    medusa: req("@medusajs/medusa/package.json").version,
    trace,
  };
let app;
async function put(file, body) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body);
}
async function walk(dir) {
  const files = [];
  for (const d of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    files.push(...(d.isDirectory() ? await walk(p) : [p]));
  }
  return files;
}
const compile = (s) =>
  ts.transpileModule(s, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      experimentalDecorators: true,
      emitDecoratorMetadata: true,
    },
  }).outputText;
async function prepare(mode) {
  const dir = path.join(out, mode);
  await mkdir(dir, { recursive: true });
  try {
    await symlink(
      path.join(consumer, "node_modules"),
      path.join(dir, "node_modules"),
      "dir",
    );
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  await put(
    path.join(dir, "package.json"),
    JSON.stringify({
      name: "extension-http-" + mode,
      private: true,
      dependencies: {
        "@medusajs/medusa": "2.22.5",
        "@medusajs/framework": "2.22.5",
        "@mantajs/core": "0.2.0",
      },
    }),
  );
  // Remove a stale pre-fix generated flat model file; keep native migration history.
  if (mode === "departments")
    await unlink(
      path.join(
        dir,
        "src/extensions/b2b-departments/modules/departments/models.js",
      ),
    ).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
  const names =
    mode === "private-own"
      ? ["b2b-private-carts", "b2b-own-orders"]
      : ["b2b-departments"];
  const middle = [];
  for (const name of names) {
    const src = path.join(root, "examples", name, "src");
    const ns = path.join(dir, "src/extensions", name);
    for (const file of await walk(src)) {
      const rel = path.relative(src, file);
      let dest = path.join(ns, rel).replace(/\.ts$/, ".js");
      let source = await readFile(file, "utf8");
      if (rel.startsWith("api/")) {
        dest = path.join(dir, "src", rel).replace(/\.ts$/, ".js");
        source = source.replace(/from "(\.[^"]+)"/g, (_, p) => {
          let target = path.join(
            ns,
            path.relative(src, path.resolve(path.dirname(file), p)),
          );
          let relative = path
            .relative(path.dirname(dest), target)
            .split(path.sep)
            .join("/");
          if (!relative.startsWith(".")) relative = "./" + relative;
          return "from " + JSON.stringify(relative);
        });
      }
      if (rel.startsWith("links/"))
        dest = path.join(dir, "src", rel).replace(/\.ts$/, ".js");
      if (rel.startsWith("links/"))
        source = source.replace(
          "../modules/departments",
          "../extensions/" + name + "/modules/departments",
        );
      await put(dest, compile(source));
    }
    middle.push(
      `...require('../extensions/${name}/middlewares').default.routes`,
    );
  }
  await put(
    path.join(dir, "src/api/middlewares.js"),
    `const {defineMiddlewares}=require('@medusajs/framework/http');module.exports.default=defineMiddlewares({routes:[${middle.join(",")}]});`,
  );
  await put(
    path.join(dir, "medusa-config.js"),
    `const {defineConfig}=require('@medusajs/framework/utils');const d=new URL(process.env.DATABASE_URL);if(!['localhost','127.0.0.1'].includes(d.hostname)||d.pathname!='/medusa_b2b_core_demo')throw Error('Local synthetic database only');module.exports=defineConfig({admin:{disable:true},projectConfig:{databaseUrl:d.toString(),http:{jwtSecret:process.env.JWT_SECRET,cookieSecret:process.env.COOKIE_SECRET,storeCors:'',adminCors:'',authCors:''}},plugins:[{resolve:'@mantajs/core',options:{}}],modules:${mode === "departments" ? "[{resolve:'./src/extensions/b2b-departments/modules/departments'}]" : "[]"}});`,
  );
  return dir;
}
async function command(dir, args, label) {
  const log = await open(path.join(dir, label + ".log"), "w", 0o600);
  const p = spawn(
    process.execPath,
    [req.resolve("@medusajs/cli/cli.js"), ...args],
    {
      cwd: dir,
      env: {
        ...process.env,
        NODE_ENV: "production",
        MEDUSA_DISABLE_TELEMETRY: "true",
      },
      stdio: ["ignore", log.fd, log.fd],
    },
  );
  const code = await new Promise((r, j) => {
    p.on("error", j);
    p.on("exit", r);
  });
  await log.close();
  assert.equal(code, 0, label + " command");
}
async function boot(dir) {
  const port = await new Promise((r) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
  const log = await open(path.join(dir, "runtime.log"), "w", 0o600);
  const child = spawn(
    process.execPath,
    [
      req.resolve("@medusajs/cli/cli.js"),
      "start",
      "--port",
      String(port),
      "--host",
      "127.0.0.1",
    ],
    {
      cwd: dir,
      env: {
        ...process.env,
        NODE_ENV: "production",
        MEDUSA_DISABLE_TELEMETRY: "true",
      },
      stdio: ["ignore", log.fd, log.fd],
    },
  );
  let exited = false;
  child.on("exit", () => {
    exited = true;
  });
  const base = "http://127.0.0.1:" + port;
  const stop = async () => {
    if (!exited) {
      child.kill("SIGTERM");
      await Promise.race([
        new Promise((r) => child.once("exit", r)),
        new Promise((r) => setTimeout(r, 5000)),
      ]);
      if (!exited) child.kill("SIGKILL");
    }
    await log.close();
  };
  app = { base, stop };
  for (let i = 0; i < 120 && !exited; i++) {
    try {
      if ((await fetch(base + "/health")).ok) return app;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw Error("Consumer did not start: " + dir);
}
async function http(route, token, method = "GET", body, expected = 200) {
  assert.ok(app.base.startsWith("http://127.0.0.1:"));
  const response = await fetch(app.base + route, {
    method,
    headers: {
      "content-type": "application/json",
      "x-publishable-api-key": fixture.publishable_key,
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  trace.push({ route, method, status: response.status, expected });
  if (response.status !== expected) {
    receipt.failureResponse = data;
    throw Error(`${method} ${route}: ${response.status}, expected ${expected}`);
  }
  return data;
}
const C = fixture.company_ids.A,
  base = "/store/b2b/companies/" + C,
  input = {
    region_id: fixture.region_id,
    sales_channel_id: fixture.sales_channel_id,
  };
async function login(email, password, type = "customer") {
  return (
    await http("/auth/" + type + "/emailpass", null, "POST", {
      email,
      password,
    })
  ).token;
}
async function tokens() {
  return {
    alice: await login(fixture.alice.email, fixture.alice.password),
    bob: await login("colleague@example.test", "ColleagueDemo!2026"),
    admin: await login("demo-admin@example.test", "DemoAdmin!2026", "user"),
  };
}
async function checkout(cart, token) {
  let p = base + "/carts/" + cart.id;
  await http(p + "/line-items", token, "POST", {
    variant_id: fixture.variant_id,
    quantity: 1,
  });
  await http(p + "/shipping-methods", token, "POST", {
    option_id: fixture.shipping_option_id,
  });
  await http(p + "/payment-sessions", token, "POST", {
    provider_id: "pp_system_default",
  });
  return (await http(p + "/complete", token, "POST", {})).order;
}
async function guards(cart, other) {
  const p = base + "/carts/" + cart.id;
  await http(p, other, "GET", undefined, 403);
  await http(
    p + "/line-items",
    other,
    "POST",
    { variant_id: fixture.variant_id, quantity: 1 },
    403,
  );
  await http(p + "/complete", other, "POST", {}, 403);
  await http("/store/carts/" + cart.id, other, "GET", undefined, 403);
}
function selection(data, key, yes, no) {
  assert.ok(data[key].some((x) => x.id === yes));
  assert.ok(!data[key].some((x) => x.id === no));
  assert.ok(data.count >= data[key].length);
  if (data[key].length < 100) assert.equal(data.count, data[key].length);
}
try {
  await boot(await prepare("private-own"));
  const t = await tokens();
  const a = (await http(base + "/carts", t.alice, "POST", input, 201)).cart,
    b = (await http(base + "/carts", t.bob, "POST", input, 201)).cart;
  receipt.privateCarts = { alice: a.id, colleague: b.id };
  for (const [token, own, other] of [
    [t.alice, a, b],
    [t.bob, b, a],
  ]) {
    const list = await http(
      "/store/private-b2b/companies/" + C + "/carts?limit=100",
      token,
    );
    selection(list, "carts", own.id, other.id);
    assert.ok(list.carts.every((c) => c.customer_id === own.customer_id));
    const page = await http(
      "/store/private-b2b/companies/" + C + "/carts?limit=1",
      token,
    );
    assert.equal(page.count, list.count);
    assert.equal(page.carts.length, 1);
    await http(base + "/carts", token, "GET", undefined, 403);
    await guards(other, token);
  }
  const personal = (await http("/store/carts", t.alice, "POST", input)).cart;
  await http("/store/carts/" + personal.id, t.alice);
  const oa = await checkout(a, t.alice),
    ob = await checkout(b, t.bob);
  receipt.ownOrders = { alice: oa.id, colleague: ob.id };
  for (const [token, own, other] of [
    [t.alice, oa, ob],
    [t.bob, ob, oa],
  ]) {
    const p = "/store/own-b2b/companies/" + C + "/orders";
    const list = await http(p + "?limit=100&customer_id=forged", token);
    selection(list, "orders", own.id, other.id);
    const one = await http(p + "?limit=1", token);
    assert.equal(one.count, list.count);
    assert.ok(one.orders.length <= 1);
    selection(
      await http(p + "/export?limit=100", token),
      "orders",
      own.id,
      other.id,
    );
    await http(p + "/" + own.id, token);
    await http(p + "/" + other.id, token, "GET", undefined, 403);
    await http(base + "/orders", token, "GET", undefined, 403);
    await http(base + "/orders/export", token, "GET", undefined, 404);
    await http(base + "/orders/" + other.id, token, "GET", undefined, 403);
    await http("/store/orders/" + other.id, token, "GET", undefined, 403);
  }
  await http("/admin/orders/" + ob.id, t.admin);
  receipt.privateAndOwnPass = true;
  await app.stop();
  app = null;
  const dir = await prepare("departments");
  await command(dir, ["db:generate", "demo_departments"], "generate");
  // Native migration generation produces TypeScript; compile only the generated extension migration.
  const module = path.join(
    dir,
    "src/extensions/b2b-departments/modules/departments",
  );
  for (const f of await walk(module))
    if (f.endsWith(".ts")) {
      await put(f.replace(/\.ts$/, ".js"), compile(await readFile(f, "utf8")));
      const { unlink } = await import("node:fs/promises");
      await unlink(f);
    }
  await command(dir, ["db:migrate"], "migrate");
  const seed = `module.exports.default=async({container})=>{const fs=require('fs');const c=container.resolve('b2b_core'),s=container.resolve('demo_departments');const buyers=await c.listBuyers({company_id:${JSON.stringify(C)},active:true},{take:null});const customers=await container.resolve('customer').listCustomers({email:[${JSON.stringify(fixture.alice.email)},'colleague@example.test']},{take:null});const result={};for(const [key,email]of [['alice',${JSON.stringify(fixture.alice.email)}],['bob','colleague@example.test']]){const customer=customers.find(c=>c.email===email),buyer=buyers.find(b=>b.customer_id===customer.id);if(!buyer)throw Error('Missing active Buyer');const d=await s.createDepartments({company_id:${JSON.stringify(C)},name:'HTTP proof '+key+' '+Date.now()});await s.createDepartmentMembers({department_id:d.id,buyer_id:buyer.id});result[key]=d.id;}fs.writeFileSync(${JSON.stringify(path.join(dir, "departments.json"))},JSON.stringify(result));};`;
  await put(path.join(dir, "seed.js"), seed);
  await command(dir, ["exec", "./seed.js"], "seed");
  const depts = JSON.parse(
    await readFile(path.join(dir, "departments.json"), "utf8"),
  );
  receipt.departments = depts;
  receipt.departmentMigrations = (await walk(module))
    .filter((f) => f.includes("/migrations/"))
    .map((f) => path.relative(root, f));
  await boot(dir);
  const dt = await tokens();
  const dept = (id) =>
    "/store/department-b2b/companies/" + C + "/departments/" + id + "/carts";
  const da = (await http(dept(depts.alice), dt.alice, "POST", input, 201)).cart,
    dbCart = (await http(dept(depts.bob), dt.bob, "POST", input, 201)).cart;
  for (const [token, id, otherId, own, other] of [
    [dt.alice, depts.alice, depts.bob, da, dbCart],
    [dt.bob, depts.bob, depts.alice, dbCart, da],
  ]) {
    selection(
      await http(dept(id) + "?limit=100", token),
      "carts",
      own.id,
      other.id,
    );
    const page = await http(dept(id) + "?limit=1", token);
    assert.equal(page.count, 1);
    assert.equal(page.carts.length, 1);
    await http(dept(otherId), token, "GET", undefined, 403);
    await http(dept(otherId), token, "POST", input, 403);
    await http(base + "/carts", token, "GET", undefined, 403);
    await http(base + "/carts", token, "POST", input, 403);
    await guards(other, token);
    await http(base + "/carts/" + own.id, token);
    const history = await http(base + "/orders?limit=100", token);
    assert.ok(
      history.orders.some((o) => o.id === oa.id) &&
        history.orders.some((o) => o.id === ob.id),
    );
    await http(base + "/orders/" + ob.id, token);
  }
  const departmentOrder = await checkout(da, dt.alice);
  receipt.departmentOrder = departmentOrder.id;
  await http(base + "/orders/" + departmentOrder.id, dt.bob);
  await http("/admin/orders/" + departmentOrder.id, dt.admin);
  await http(
    dept(depts.alice),
    dt.alice,
    "POST",
    { ...input, sales_channel_id: "sc_forged" },
    403,
  );
  receipt.pass = true;
} catch (error) {
  receipt.pass = false;
  receipt.error = error.stack;
  process.exitCode = 1;
  console.error(error.message);
} finally {
  if (app) await app.stop();
  receipt.checks = trace.length;
  await put(path.join(out, "receipt.json"), JSON.stringify(receipt, null, 2));
  console.log(
    JSON.stringify({
      pass: receipt.pass,
      checks: trace.length,
      receipt: path.join(out, "receipt.json"),
    }),
  );
}
