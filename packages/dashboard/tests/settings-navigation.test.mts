import { test } from "node:test"
import assert from "node:assert/strict"
import { placeCommerceSettings } from "../src/lib/commerce-space/settings-navigation.ts"

test("B2B settings group leaves native General and unrelated extensions intact", () => {
  const extensions = [
    { to: "/settings/company-access", label: "Company access" },
    { to: "/settings/company-commerce", label: "Commerce type" },
    { to: "/settings/announcements", label: "Announcements" },
    { to: "/settings/custom-company-commerce", label: "Other plugin" },
    { to: "/settings/b2b/purchasing", label: "Purchasing" },
  ]
  const general = [{ to: "/settings/store", label: "Store" }]
  const result = placeCommerceSettings(general, extensions)
  assert.deepEqual(result.general, general)
  assert.deepEqual(result.b2b.map(e => e.to), ["/settings/company-access", "/settings/company-commerce", "/settings/b2b/purchasing"])
  assert.equal(result.b2b[0], extensions[0])
  assert.deepEqual(result.extensions.map(e => e.to), ["/settings/announcements", "/settings/custom-company-commerce"])
  assert.deepEqual(placeCommerceSettings(general, []), { general, b2b: [], extensions: [] })
  assert.equal(extensions.length, 5)
})

test("existing entry placement and trailing slashes cannot duplicate a B2B setting", () => {
 const result = placeCommerceSettings([{ to: "/settings/company-commerce/" }], [{ to: "/settings/company-commerce" }])
 assert.equal(result.general.length, 0)
 assert.equal(result.b2b.length, 1)
 assert.equal(result.extensions.length, 0)
})

test("company business rules join B2B settings while generic Bank and Documents stay separate", () => {
 const entries=[{to:"/settings/quotation"},{to:"/settings/sales-proposals"},{to:"/settings/purchase-rules"},{to:"/settings/company-credit"},{to:"/settings/lists"},{to:"/settings/approvals"},{to:"/settings/bank-transfer"},{to:"/settings/documents"}]
 const result=placeCommerceSettings([],entries)
 assert.deepEqual(result.b2b.map(entry=>entry.to),["/settings/quotation","/settings/sales-proposals","/settings/purchase-rules","/settings/company-credit","/settings/lists","/settings/approvals"])
 assert.deepEqual(result.extensions.map(entry=>entry.to),["/settings/bank-transfer","/settings/documents"])
})
