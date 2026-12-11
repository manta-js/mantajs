import { test } from "node:test"
import assert from "node:assert/strict"
import { placeCommerceSettings } from "../src/lib/commerce-space/settings-navigation.ts"

test("Core owns the only Commerce page, Dashboard relocates its entry and preserves other extensions", () => {
  const extensions = [
    { to: "/settings/company-commerce", label: "Company commerce" },
    { to: "/settings/announcements", label: "Announcements" },
    { to: "/settings/custom-company-commerce", label: "Other plugin" },
  ]
  const general = [{ to: "/settings/store", label: "Store" }]
  const result = placeCommerceSettings(general, extensions)
  assert.deepEqual(result.general.map(e => e.to), ["/settings/company-commerce", "/settings/store"])
  assert.equal(result.general[0], extensions[0])
  assert.deepEqual(result.extensions.map(e => e.to), ["/settings/announcements", "/settings/custom-company-commerce"])
  assert.deepEqual(placeCommerceSettings(general, []), { general, extensions: [] })
  assert.equal(extensions.length, 3)
  assert.deepEqual(placeCommerceSettings([], [{ to: "/settings/company-commerce/" }]).extensions, [])
})
