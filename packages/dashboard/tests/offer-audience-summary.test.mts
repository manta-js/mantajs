import test from "node:test"
import assert from "node:assert/strict"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { tsImport } from "tsx/esm/api"

const { OfferAudienceSummary } = await tsImport("../src/hooks/offer-audience-summary.tsx", import.meta.url)

const targets = Array.from({ length: 8 }, (_, i) => ({ id: String(i), name: "Retailer " + i }))
function render(count: number, withGroup = false) {
  return renderToStaticMarkup(React.createElement(OfferAudienceSummary, {
    companies: targets.slice(0, count),
    groups: withGroup ? [{ id: "g1", name: "Teamwear partners" }] : [],
    commerce: "b2b",
  }))
}

test("company group only shows its name and omits the empty company list", () => {
  const html = render(0, true)
  assert.match(html, /Teamwear partners/)
  assert.equal(html.match(/<section/g)?.length, 1)
  assert.doesNotMatch(html, /companyCount/)
})
test("show five assigned companies before expanding, retaining the group name", () => {
  assert.doesNotMatch(render(5), /aria-expanded/)
  const html = render(8, true)
  assert.match(html, /Teamwear partners/)
  assert.match(html, /Retailer 4/)
  assert.doesNotMatch(html, /Retailer 5/)
  assert.match(html, /aria-expanded="false"/)
})
test("unrestricted offers do not render empty lists", () => {
  assert.match(render(0), /offers.unrestricted/)
  assert.doesNotMatch(render(0), /<section/)
})
