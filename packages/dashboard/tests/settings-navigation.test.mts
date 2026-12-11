import { test } from "node:test"
import assert from "node:assert/strict"
import { filterCommerceSettingsExtensions } from "../src/lib/commerce-space/settings-navigation.ts"

test("Dashboard Commerce replaces only the Core fallback, preserving Medusa announcements and other extensions", () => {
  const extensions = [
    { to: "/settings/company-commerce", label: "Company commerce" },
    { to: "/settings/announcements", label: "Announcements" },
    { to: "/settings/custom-company-commerce", label: "Other plugin" },
  ]
  assert.deepEqual(filterCommerceSettingsExtensions(extensions, true).map(e => e.to), ["/settings/announcements", "/settings/custom-company-commerce"])
  assert.deepEqual(filterCommerceSettingsExtensions(extensions, false), extensions)
  assert.equal(extensions.length, 3)
  assert.deepEqual(filterCommerceSettingsExtensions([{ to: "/settings/company-commerce/" }], true), [])
})
