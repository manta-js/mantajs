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
const { default: SettingsPage, config: settingsConfig } = require("../src/admin/routes/settings/approvals/page.tsx") as { default: React.ComponentType; config: { label: string; translationNs: string; permissions: string[] } };
const { config: listConfig } = require("../src/admin/routes/b2b/approvals/page.tsx") as { config: typeof settingsConfig };
// Native Combobox requires IntersectionObserver: authorized forms and their
// behavior are verified in the real Chromium recipe, not a fabricated SSR DOM.
test("native read permission protects settings before mounting Company resources", () => {
 assert.equal(renderToStaticMarkup(React.createElement(PermissionsProvider, { policy: { permissions: [] } }, React.createElement(SettingsPage))), "");
});
test("native menu and settings use the independent Approvals namespace and Company permission", () => {
 for (const config of [settingsConfig, listConfig]) { assert.equal(config.label, "Approvals"); assert.equal(config.translationNs, "manta-approvals"); assert.deepEqual(config.permissions, ["b2b_company:read"]); }
});
