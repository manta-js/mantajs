import assert from "node:assert/strict";
import test from "node:test";

// Explicit local consumer fixture. Run once with Core and once with Sales enabled.
const composition = process.env.MANTA_TEST_COMPOSITION;
const key = process.env.MANTA_TEST_PUBLISHABLE_KEY;
const origin = "http://127.0.0.1:9000";

test("the packed Store reports the installed plugins without granting Admin access", async () => {
  assert.ok(composition === "core" || composition === "suite");
  assert.ok(key);
  const headers = { "x-publishable-api-key": key };
  const response = await fetch(origin + "/store/b2b/starter-capabilities", {
    headers,
    redirect: "error",
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  const capabilities = await response.json();
  assert.equal(capabilities.core, true);
  assert.equal(capabilities.mode, "mixed");
  const sales = capabilities.extensions.sales_proposals;
  if (composition === "suite") {
    assert.equal(sales.installed, true);
    assert.equal(sales.canInitiate, true);
    assert.equal(sales.merchant, true);
  } else {
    assert.equal(sales, undefined);
  }

  const paths = ["/admin/b2b/companies"];
  if (composition === "suite") paths.push("/admin/b2b/sales-proposals");
  for (const path of paths) {
    const result = await fetch(origin + path, { headers, redirect: "error" });
    assert.equal(result.status, 401, path);
  }
});
