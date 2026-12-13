import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
Object.assign(globalThis, { __BACKEND_URL__: "/", __AUTH_TYPE__: "session", __JWT_TOKEN_STORAGE_KEY__: "medusa_auth_token", __BASE__: "/app" });
const require = createRequire(import.meta.url);
const i18next = require("i18next") as typeof import("i18next").default;
const { initReactI18next } = require("react-i18next") as typeof import("react-i18next");
await i18next.use(initReactI18next).init({ lng: "en", fallbackLng: "en", resources: {}, interpolation: { escapeValue: false } });
const { PermissionsProvider } = require("@medusajs/dashboard/hooks") as typeof import("@medusajs/dashboard/hooks");
const { MemoryRouter } = require("react-router-dom") as typeof import("react-router-dom");
const { default: SettingsPage } = require("../src/admin/routes/settings/approvals/page.tsx") as { default: React.ComponentType };
function render(permissions: ("b2b_company:read" | "b2b_company:update")[]) { return renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(PermissionsProvider, { policy: { permissions } }, React.createElement(SettingsPage)))); }
test("merchant can configure monthly autonomy through native settings without deciding for a Buyer", () => {
  const html = render(["b2b_company:read", "b2b_company:update"]);
  for (const text of ["Approvals", "Company", "Monthly autonomy", "Zero means no autonomous order placement."]) assert.ok(html.includes(text), text);
  assert.equal(render([]), "");
  assert.ok(!html.includes("Approve request")); assert.ok(!html.includes("Reject request"));
});
