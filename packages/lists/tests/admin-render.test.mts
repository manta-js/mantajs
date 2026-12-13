import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { TooltipProvider } from "@medusajs/ui";

// Native Admin build-time settings, supplied here as they are by admin-bundler.
Object.assign(globalThis, { __BACKEND_URL__: "/", __AUTH_TYPE__: "session", __JWT_TOKEN_STORAGE_KEY__: "medusa_auth_token", __BASE__: "/app" });
const require = createRequire(import.meta.url);
const { PermissionsProvider } = require("@medusajs/dashboard/hooks") as typeof import("@medusajs/dashboard/hooks");
const { default: ListsPage } = require("../src/admin/routes/lists/page.tsx") as { default: React.ComponentType };
const { default: SettingsPage } = require("../src/admin/routes/settings/lists/page.tsx") as { default: React.ComponentType };
function render(page: React.ComponentType, permissions: ("store:read" | "store:update")[]) {
  return renderToStaticMarkup(React.createElement(MemoryRouter, {}, React.createElement(PermissionsProvider, { policy: { permissions } }, React.createElement(TooltipProvider, {}, React.createElement(page)))));
}
test("native merchant table shows creation only to an authorized updater", () => {
  const reader = render(ListsPage, ["store:read"]);
  assert.ok(reader.includes("Lists"));
  assert.ok(reader.includes("Search title or list ID"));
  assert.ok(!reader.includes("Create list"));
  const updater = render(ListsPage, ["store:read", "store:update"]);
  assert.ok(updater.includes("Create list"));
  assert.equal(render(ListsPage, []), "");
});
test("native settings expose independent feature controls and hide the page without read permission", () => {
  const html = render(SettingsPage, ["store:read", "store:update"]);
  for (const label of ["Enable Lists", "Personal lists", "Company lists", "Merchant templates", "preserves lists"]) assert.ok(html.includes(label), label);
  assert.equal(render(SettingsPage, []), "");
});
