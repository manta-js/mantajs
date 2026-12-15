import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import PurchaseRulesPage from "../src/admin/routes/settings/purchase-rules/page";
import RuleLists from "../src/admin/routes/settings/purchase-rules/rule-lists";

test("initial rules controls cannot open a draft before settings and list permissions load", () => {
  // Effects do not run during SSR: this is the real first frame a fast click can reach.
  for (const element of [
    createElement(PurchaseRulesPage),
    createElement(RuleLists, { featureEnabled: true }),
  ]) {
    const html = renderToStaticMarkup(element);
    const buttons = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)]
      .filter(match => match[2].replace(/<[^>]*>/g, "").trim() === "Create rule");
    assert.equal(buttons.length, 1, "One native Create rule control must be rendered");
    // Tokenize complete attributes, so aria-disabled/data-disabled or CSS classes cannot pass.
    const attributes = [...buttons[0][1].matchAll(/(?:^|\s)([^\s=]+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g)]
      .map(match => match[1]);
    assert(attributes.includes("disabled"), "The native button must be disabled while either setting is unknown");
  }
});

test("the settings entry exposes both targeted purchase rules and cart exceptions", () => {
  const html = renderToStaticMarkup(createElement(PurchaseRulesPage));
  assert.match(html, /aria-label="Purchase rule sections"/);
  assert.match(html, /href="#purchase-rule-lists"/);
  assert.match(html, /href="#purchase-order-defaults"/);
  assert.match(html, /company group or company targeting/);
  assert.match(html, /never its purchase lots/);
});
