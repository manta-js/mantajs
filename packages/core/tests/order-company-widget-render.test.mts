// Real React SSR + public router context. Only the resource hook is instrumented:
// these are component contract tests, not mocked backend or browser evidence.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { build, stop } from "esbuild";
import type { Plugin } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";

interface OrderFixture { id: string; email: string; created_at: string }
interface CompanyContext {
  company_id: string;
  origin: string;
  placed_by_actor_type: "user" | "customer" | "system";
  snapshot: { company: { name: string }; contact_email: string };
}
interface ResourceFixture {
  loading?: boolean;
  error?: string;
  refresh?: () => void;
  data?: { b2b_context?: CompanyContext; company?: { name: string } };
}
declare global {
  var __orderCompanyWidget: { calls: string[]; resource: ResourceFixture };
}
function widget(value: unknown): React.ComponentType<{ data: OrderFixture }> {
  assert.ok(typeof value === "object" && value !== null && "default" in value);
  assert.equal(typeof value.default, "function", "bundled widget must export a React component");
  return value.default as React.ComponentType<{ data: OrderFixture }>;
}

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const result = await build({
  entryPoints: [process.env.ORDER_COMPANY_WIDGET_ENTRY || path.join(root, "src/admin/widgets/order-company.tsx")],
  bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic",
  plugins: [{ name: "resource-boundary", setup(builder) {
    builder.onResolve({ filter: /^file:\/\// }, args => ({ path: args.path, external: true }));
    builder.onResolve({ filter: /^(react(?:\/jsx-runtime)?|react-router-dom|@medusajs\/ui)$/ }, args => ({ path: pathToFileURL(require.resolve(args.path)).href, external: true }));
    builder.onResolve({ filter: /^@medusajs\/admin-sdk$/ }, () => ({ path: "widget-config", namespace: "boundary" }));
    builder.onResolve({ filter: /^\.\.\/lib\/api$/ }, () => ({ path: "resource", namespace: "boundary" }));
    builder.onResolve({ filter: /^\.\.\/components\/table$/ }, () => ({ path: "error-state", namespace: "boundary" }));
    builder.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ loader: "js", contents:
      args.path === "widget-config" ? "export const defineWidgetConfig = config => config;"
      : args.path === "resource" ? `export const date = value => String(value); export const useResource = path => { globalThis.__orderCompanyWidget.calls.push(path); return globalThis.__orderCompanyWidget.resource; };`
      // ErrorState's native table dependency is outside the resource boundary.
      // Keep the observable error/retry contract without a DataTable provider.
      : `import React from ${JSON.stringify(pathToFileURL(require.resolve("react")).href)}; export const ErrorState = ({message,retry}) => React.createElement("div", {role:"alert"}, message, React.createElement("button", {onClick:retry}, "Retry"));`,
    }));
  } } satisfies Plugin],
});
const emitted = result.outputFiles[0];
assert.ok(emitted, "esbuild must emit the widget fixture");
const loaded: unknown = await import(`data:text/javascript;base64,${Buffer.from(emitted.text).toString("base64")}`);
const OrderCompany = widget(loaded);
stop();
const data: OrderFixture = { id: "order_synthetic", email: "contact@example.test", created_at: "2026-12-03" };
const render = (url: string, resource: ResourceFixture, basename = "/"): { html: string; calls: string[] } => {
  globalThis.__orderCompanyWidget = { calls: [], resource };
  const html = renderToStaticMarkup(React.createElement(MemoryRouter, { basename, initialEntries: [url] }, React.createElement(OrderCompany, { data })));
  return { html, calls: [...globalThis.__orderCompanyWidget.calls] };
};

for (const [basename, prefix] of [["/", ""], ["/app", "/app"], ["/merchant/admin", "/merchant/admin"]]) {
  test(`personal order never mounts the Company resource under ${basename}`, () => {
    const result = render(`${prefix}/orders/order_synthetic`, { error: "B2B not found", refresh() {} }, basename);
    assert.deepEqual(result.calls, []);
    assert.equal(result.html, "");
  });
  test(`business order retains its Company snapshot under ${basename}`, () => {
    const result = render(`${prefix}/b2b/orders/order_synthetic`, { data: { b2b_context: { company_id: "company_synthetic", origin: "admin", placed_by_actor_type: "user", snapshot: { company: { name: "Company at purchase" }, contact_email: "transaction@example.test" } }, company: { name: "Current company" } } }, basename);
    assert.deepEqual(result.calls, ["/admin/b2b/orders/order_synthetic/context"]);
    assert.match(result.html, /B2B order/);
    assert.match(result.html, /Company at purchase/);
    assert.match(result.html, /transaction@example.test/);
    assert.match(result.html, /Merchant/);
    assert.ok(result.html.includes(`href="${prefix}/b2b/companies/company_synthetic"`));
  });
}

test("business context errors stay visible and retryable rather than being hidden as personal", () => {
  const result = render("/app/b2b/orders/order_synthetic", { error: "Company context permission denied", refresh() {} }, "/app");
  assert.deepEqual(result.calls, ["/admin/b2b/orders/order_synthetic/context"]);
  assert.match(result.html, /role="alert"/);
  assert.match(result.html, /Company context permission denied/);
  assert.match(result.html, /Retry/);
});
test("business context loading still mounts exactly its own resource", () => {
  const result = render("/b2b/orders/order_synthetic", { loading: true });
  assert.deepEqual(result.calls, ["/admin/b2b/orders/order_synthetic/context"]);
  assert.ok(result.html.length > 0);
  assert.doesNotMatch(result.html, /B2B order|Retry/);
});
test("business route with no attribution remains empty after its legitimate read", () => {
  const result = render("/b2b/orders/order_synthetic", { data: {} });
  assert.deepEqual(result.calls, ["/admin/b2b/orders/order_synthetic/context"]);
  assert.equal(result.html, "");
});
for (const url of ["/b2b/orders-other/order_synthetic", "/orders/b2b/orders/order_synthetic", "/b2b/buyers/customer_synthetic"]) {
  test(`route boundary does not broaden to ${url}`, () => {
    const result = render(url, { error: "Should not mount", refresh() {} });
    assert.deepEqual(result.calls, []);
    assert.equal(result.html, "");
  });
}
