import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
const base = "http://127.0.0.1:9102",
  trace = [],
  proofs = [],
  files = [];
let token, emptyCompany, error;
async function api(path, method = "GET", body) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const d = await r.json();
  trace.push({ method, path, status: r.status });
  assert.ok(r.ok, `${method} ${path}: ${r.status} ${JSON.stringify(d)}`);
  return d;
}
const preview = JSON.parse(
  await readFile("artifacts/b2b-core-v2/preview-state.json", "utf8"),
);
async function exported(path) {
  const before = new Set(
    (await api("/admin/notifications?limit=100")).notifications.map(
      (n) => n.id,
    ),
  );
  const start = await api(path, "POST", {});
  assert.ok(start.transaction_id);
  let notification;
  for (let i = 0; i < 100; i++) {
    notification = (
      await api("/admin/notifications?limit=100")
    ).notifications.find(
      (n) => !before.has(n.id) && n.data?.title === "Order export",
    );
    if (notification) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.ok(
    notification?.data?.file,
    "Native export must complete with its download notification",
  );
  const url = new URL(notification.data.file.url);
  assert.equal(url.origin, preview.url);
  assert.ok(url.pathname.startsWith("/api/static/"));
  const fileId = decodeURIComponent(url.pathname.split("/static/")[1]);
  const file = (await api("/admin/uploads/" + encodeURIComponent(fileId))).file;
  files.push(file.id);
  const r = await fetch(file.url, {
    headers: {
      authorization:
        "Basic " +
        Buffer.from(preview.username + ":" + preview.password).toString(
          "base64",
        ),
    },
  });
  assert.equal(r.status, 200);
  trace.push({ method: "GET", path: url.pathname, status: r.status });
  return {
    transaction_id: start.transaction_id,
    file_id: file.id,
    csv: await r.text(),
  };
}

try {
  const f = await api("/demo/config");
  assert.equal(f.core_demo, true);
  token = (
    await api("/auth/user/emailpass", "POST", {
      email: "demo-admin@example.test",
      password: "DemoAdmin!2026",
    })
  ).token;
  const placed = (
    await api(`/admin/b2b/orders?company_id=${f.company_ids.A}&limit=5`)
  ).orders;
  assert.ok(placed.length);
  const orderId = placed[0].id;
  const result = await exported(
    `/admin/b2b/orders/export?company_id=${f.company_ids.A}&id=${orderId}`,
  );
  assert.ok(result.csv.includes(orderId));
  for (const o of (
    await api(`/admin/b2b/orders?company_id=${f.company_ids.B}&limit=100`)
  ).orders)
    assert.ok(!result.csv.includes(o.id));
  proofs.push({
    scenario:
      "Company native CSV export restricts IDs and excludes other Company",
    transaction_id: result.transaction_id,
    file_id: result.file_id,
    exported_order_id: orderId,
    csv_bytes: Buffer.byteLength(result.csv),
  });
  emptyCompany = (
    await api("/admin/b2b/companies", "POST", {
      name: "Export empty " + Date.now(),
      slug: "export-empty-" + Date.now(),
      currency_code: "eur",
    })
  ).company;
  const empty = await exported(
    `/admin/b2b/orders/export?company_id=${emptyCompany.id}`,
  );
  assert.equal(empty.csv, "");
  proofs.push({
    scenario:
      "Empty Company native CSV exports no rows, never all native Orders",
    transaction_id: empty.transaction_id,
    file_id: empty.file_id,
    csv_bytes: 0,
  });
  const mismatch = await exported(
    `/admin/b2b/orders/export?company_id=${f.company_ids.B}&id=${orderId}`,
  );
  assert.equal(mismatch.csv, "");
  proofs.push({
    scenario: "Caller Order ID filter intersects Company scope",
    transaction_id: mismatch.transaction_id,
    file_id: mismatch.file_id,
    csv_bytes: 0,
  });
} catch (e) {
  error = { message: e.message, stack: e.stack };
  console.error(e.stack);
  process.exitCode = 1;
} finally {
  const cleanupErrors = [];
  for (const id of files)
    try {
      await api("/admin/uploads/" + encodeURIComponent(id), "DELETE");
    } catch (e) {
      cleanupErrors.push(e.message);
    }
  if (emptyCompany)
    try {
      await api("/admin/b2b/companies/" + emptyCompany.id, "POST", {
        status: "suspended",
      });
    } catch (e) {
      cleanupErrors.push(e.message);
    }
  await mkdir("artifacts/b2b-guide", { recursive: true });
  await writeFile(
    "artifacts/b2b-guide/export-receipt.json",
    JSON.stringify(
      {
        result: error || cleanupErrors.length ? "failed" : "passed",
        checks: trace.length,
        trace,
        proofs,
        cleanupErrors,
        ...(error ? { error } : {}),
      },
      null,
      2,
    ),
  );
  if (cleanupErrors.length) process.exitCode = 1;
}
console.log(`${trace.length} HTTP; ${proofs.length} CSV outcomes`);
