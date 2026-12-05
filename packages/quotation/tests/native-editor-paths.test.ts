import assert from "node:assert/strict";
import { test } from "node:test";
import {
  negotiationRequestPath,
  negotiationScreenPath,
} from "../src/admin/shared/commerce/paths";

test("native editing uses its negotiation facade and preserves query and action identifiers", () => {
  assert.equal(
    negotiationRequestPath(
      "/admin/draft-orders/order_1/edit/items/action_1?fields=total",
      "proposal_a",
      "order_1",
    ),
    "/admin/b2b/negotiations/proposal_a/native/draft-orders/order_1/edit/items/action_1?fields=total",
  );
  assert.equal(
    negotiationRequestPath(
      "/admin/b2b/orders/order_1/preview",
      "proposal_b",
      "order_1",
    ),
    "/admin/b2b/negotiations/proposal_b/native/orders/order_1/preview",
  );
  assert.equal(
    negotiationRequestPath(
      "/admin/orders/order_1/changes",
      "proposal_a",
      "order_1",
    ),
    "/admin/b2b/negotiations/proposal_a/native/orders/order_1/changes",
  );
});
test("one editor cannot address another draft, or create a replacement draft", () => {
  assert.throws(
    () =>
      negotiationRequestPath(
        "/admin/orders/order_other",
        "proposal_a",
        "order_1",
      ),
    /another negotiation/,
  );
  assert.throws(
    () =>
      negotiationRequestPath(
        "/admin/b2b/draft-orders",
        "proposal_a",
        "order_1",
      ),
    /native Draft orders/,
  );
});
test("native product, shipping and region catalogs stay shared; customer selection uses B2B buyers", () => {
  assert.equal(
    negotiationRequestPath("/admin/products?limit=20", "proposal_a", "order_1"),
    "/admin/products?limit=20",
  );
  for (const path of [
    "/admin/regions?limit=20",
    "/admin/shipping-options?region_id=reg_1",
    "/admin/products/prod_1?fields=%2Bvariants",
  ]) {
    assert.equal(negotiationRequestPath(path, "proposal_a", "order_1"), path);
  }
  assert.equal(
    negotiationRequestPath(
      "/admin/customers/customer_1",
      "proposal_a",
      "order_1",
    ),
    "/admin/b2b/buyers/customer_1",
  );
});
test("editing stays in the same negotiation and acceptance links to native B2B order", () => {
  assert.equal(
    negotiationScreenPath(
      "/draft-orders/order_1/items",
      "/b2b/quote-requests/proposal_a",
      "order_1",
    ),
    "/b2b/quote-requests/proposal_a/draft/order_1/items",
  );
  assert.equal(
    negotiationScreenPath(
      "/b2b/draft-orders/order_1",
      "/b2b/sales-proposals/proposal_b",
      "order_1",
    ),
    "/b2b/sales-proposals/proposal_b/draft/order_1",
  );
  assert.equal(
    negotiationScreenPath(
      "/orders/order_1",
      "/b2b/sales-proposals/proposal_b",
      "order_1",
    ),
    "/b2b/orders/order_1",
  );
});

test("negotiations use B2B promotion collections, details and delivered subresources without changing suffixes", () => {
  for (const suffix of [
    "",
    "/",
    "?limit=20&offset=0&code=B2B%2BSAVE&fields=%2Brules",
    "#section",
    "/promo_1",
    "/promo_1?fields=%2Brules#section",
    "/promo_a%2Fb/rules/batch?expand=rules",
    "/promo_1/target-rules/batch",
    "/promo_1/buy-rules/batch",
    "/promo_1/audience?fields=%2Brules",
    "/promo_1/rules?limit=10",
    "/rule-attribute-options-extra",
    "/rule-value-options-extra",
  ]) {
    const path = `/admin/promotions${suffix}`;
    const expected = `/admin/b2b/promotions${suffix}`;
    assert.equal(
      negotiationRequestPath(path, "proposal_a", "order_1"),
      expected,
    );
    assert.equal(
      negotiationRequestPath(expected, "proposal_a", "order_1"),
      expected,
      "Already B2B stays unchanged",
    );
  }
});
test("native promotion rule metadata stays on the shared endpoints actually delivered by Medusa", () => {
  for (const path of [
    "/admin/promotions/rule-attribute-options/rules?promotion_type=standard",
    "/admin/promotions/rule-value-options/buy-rules/attr_1?q=Product%2B1&limit=20",
    "/admin/promotions/rule-attribute-options?limit=20",
    "/admin/promotions/rule-value-options#options",
  ]) {
    assert.equal(negotiationRequestPath(path, "proposal_a", "order_1"), path);
  }
});
test("promotion-like prefixes outside the promotion resource are never rewritten", () => {
  for (const path of [
    "/admin/promotion-foo",
    "/admin/promotions-foo?limit=20",
    "/admin/promotions_extra/id",
    "/admin/promotionsfoo",
    "/other/admin/promotions",
    "/admin/product-promotions/promo_1",
  ]) {
    assert.equal(negotiationRequestPath(path, "proposal_a", "order_1"), path);
  }
});
