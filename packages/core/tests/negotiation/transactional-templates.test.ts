import assert from "node:assert/strict";
import { test } from "node:test";
import { renderCommercialEmail } from "../../src/negotiation/lib/transactional-templates";

const input = {
  event: "offer.published",
  locale: "fr",
  brand: { name: "Sample Wholesale", contact_email: "support@example.test" },
  offer: {
    reference: "Q-42",
    company_name: "Company A",
    action_url: "https://shop.example.test/account/offers/Q-42",
    message: "Published terms",
  },
};
test("commercial email templates share branding and localized transactional content", () => {
  const email = renderCommercialEmail(input);
  assert.match(email.subject, /Q-42/);
  assert.match(email.subject, /proposition/i);
  assert.match(email.html, /Sample Wholesale/);
  assert.match(
    email.html,
    /https:\/\/shop.example.test\/account\/offers\/Q-42/,
  );
  assert.match(email.text, /Company A/);
  assert.match(email.text, /Published terms/);
  const quotation = renderCommercialEmail({
    ...input,
    event: "quotation.requested",
    locale: "en",
  });
  assert.match(quotation.subject, /quotation request/i);
});
test("untrusted quote text cannot insert markup and unsafe action URLs are rejected", () => {
  const email = renderCommercialEmail({
    ...input,
    offer: {
      ...input.offer,
      company_name: '<img src=x onerror="alert(1)">',
      message: "<script>private</script>",
    },
  });
  assert.ok(!email.html.includes("<script>"));
  assert.ok(!email.html.includes("<img src=x"));
  assert.match(email.html, /&lt;script&gt;/);
  assert.throws(() =>
    renderCommercialEmail({
      ...input,
      offer: { ...input.offer, action_url: "javascript:alert(1)" },
    }),
  );
  assert.throws(() =>
    renderCommercialEmail({
      ...input,
      brand: { ...input.brand, name: "Injected\r\nBcc: victim@example.test" },
    }),
  );
});
