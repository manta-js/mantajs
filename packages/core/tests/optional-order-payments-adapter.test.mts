import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
const require = createRequire(import.meta.url);
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { build } = require("esbuild");

test("Core keeps native payment presentation with the unmodified Medusa Dashboard", async () => {
  // Constants supplied by the native Medusa Admin bundler.
  Object.assign(globalThis, { __BACKEND_URL__: "/", __AUTH_TYPE__: "session", __JWT_TOKEN_STORAGE_KEY__: "", __BASE__: "/", __STOREFRONT_URL__: "", __MAX_UPLOAD_FILE_SIZE__: 1048576 });
  const native = require("@medusajs/dashboard/components");
  assert.equal(Reflect.get(native, "OrderPaymentsAdapter"), undefined);
  const file = fileURLToPath(new URL("../src/admin/commerce/optional-order-payments-adapter.tsx", import.meta.url));
  const result = await build({ entryPoints: [file], bundle: true, write: false, format: "cjs", platform: "node", packages: "external", jsx: "automatic" });
  const module = { exports: {} as { default: import("react").ComponentType<any> } };
  new Function("require", "module", "exports", "__filename", "__dirname", result.outputFiles[0].text)(require, module, module.exports, file, path.dirname(file));
  const order = { id: "order_native_capability" };
  const html = renderToStaticMarkup(React.createElement(module.exports.default, { order, children: (presentation: unknown) => {
    assert.deepEqual(presentation, {});
    return React.createElement("button", null, "Capture card payment");
  } }));
  assert.match(html, /Capture card payment/);
});
