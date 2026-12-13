import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

// Native Admin build-time settings, supplied here as they are by admin-bundler.
Object.assign(globalThis, { __BACKEND_URL__: "/", __AUTH_TYPE__: "session", __JWT_TOKEN_STORAGE_KEY__: "medusa_auth_token", __BASE__: "/app" });
const require = createRequire(import.meta.url);
const i18next = require("i18next") as typeof import("i18next").default;
const { initReactI18next } = require("react-i18next") as typeof import("react-i18next");
await i18next.use(initReactI18next).init({ lng: "en", fallbackLng: "en", resources: {}, interpolation: { escapeValue: false } });
const { PermissionsProvider } = require("@medusajs/dashboard/hooks") as typeof import("@medusajs/dashboard/hooks");
const { default: SettingsPage, config: settingsConfig } = require("../src/admin/routes/settings/lists/page.tsx") as { default: React.ComponentType; config: { label: string; translationNs: string } };
const { config: listConfig } = require("../src/admin/routes/lists/page.tsx") as { config: { label: string; translationNs: string } };
function render(page: React.ComponentType, permissions: ("store:read" | "store:update")[]) {
  return renderToStaticMarkup(React.createElement(PermissionsProvider, { policy: { permissions } }, React.createElement(page)));
}
test("native settings expose independent feature controls and hide the page without read permission", () => {
  const html = render(SettingsPage, ["store:read", "store:update"]);
  for (const label of ["Enable Lists", "Personal lists", "Company lists", "Merchant templates", "preserves lists"]) assert.ok(html.includes(label), label);
  assert.equal(render(SettingsPage, []), "");
  assert.equal((html.match(/role="switch"/g) || []).length, 4);
  assert.ok(!render(SettingsPage, ["store:read"]).includes('role="switch"'));
});


test("native sidebar and document titles share the independent Lists translation namespace", () => {
  for (const config of [settingsConfig, listConfig]) {
    assert.equal(config.label, "Lists");
    assert.equal(config.translationNs, "manta-lists");
  }
});
