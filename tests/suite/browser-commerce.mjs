import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { suiteClient } from "./client.mjs";
import { selectNativeDelivery, createNativeDraft } from "./browser-ui.mjs";
const [fixturePath, evidencePath] = process.argv.slice(2);
assert.ok(
  fixturePath && evidencePath,
  "Usage: browser-commerce.mjs fixture.json evidence-directory",
);
mkdirSync(evidencePath, { recursive: true });
const s = await suiteClient(
  fixturePath,
  resolve(evidencePath, "PRECONDITIONS.json"),
);
const base = process.env.SUITE_BASE_URL || "http://127.0.0.1:9978";
const require = createRequire(
  process.env.SUITE_PLAYWRIGHT_PACKAGE || import.meta.url,
);
const { chromium } = require("@playwright/test");
const receipt = {
  started_at: new Date().toISOString(),
  status: "running",
  scenarios: [],
  boundary:
    "Real API prepares a customer cart; every merchant action uses the actual Admin UI.",
};
const save = () =>
  writeFileSync(
    resolve(evidencePath, "COMMERCE_BROWSER.json"),
    JSON.stringify(receipt, null, 2),
  );
const browser = await chromium.launch({
  executablePath: process.env.SUITE_CHROMIUM,
  headless: true,
  args: ["--no-sandbox"],
});
let page;
try {
  const source =
    process.env.SUITE_UI_OFFER_ONLY === "true" ||
    process.env.SUITE_UI_RFQ === "true"
      ? null
      : await s.cart(2);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
  });
  page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname.endsWith("/proposal")
    ) {
      receipt.publication_requests ??= [];
      receipt.publication_requests.push({
        at: new Date().toISOString(),
        body: request.postDataJSON(),
      });
      save();
    }
  });
  page.on("response", async (response) => {
    const path = new URL(response.url()).pathname;
    if (!path.startsWith("/admin/b2b/")) return;
    if (response.status() >= 400) {
      receipt.network_errors ??= [];
      receipt.network_errors.push({
        path,
        status: response.status(),
        error: await response.text(),
      });
      save();
    }
    if (
      response.request().method() === "GET" &&
      path.includes("/draft-orders/")
    ) {
      try {
        const data = await response.json();
        receipt.observed_versions ??= [];
        receipt.observed_versions.push({
          at: new Date().toISOString(),
          path,
          native_version: data.draft_order?.version,
          observed_version: data.draft_version,
          proposition: data.proposition ?? null,
          revision: data.proposition?.revision,
        });
        save();
      } catch {}
    }
  });
  await page.goto(base + "/app/login");
  await page.locator('input[name="email"]').fill(s.fixture.merchant.email);
  await page
    .locator('input[type="password"]')
    .fill(s.fixture.merchant.password);
  await page.getByRole("button", { name: /continue|log in|sign in/i }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/login"));
  assert.equal(
    (await context.request.get(base + "/admin/users/me")).status(),
    200,
  );
  let offerId;
  let requestedOnly = false;
  if (source) {
    await createNativeDraft(page, base, s, receipt, save);
    await page.screenshot({
      path: resolve(evidencePath, "native-created-edited.png"),
    });
    await page.goto(base + "/app/b2b/carts/" + source.id);
    await page
      .getByRole("heading", { name: "Cart " + source.id, exact: true })
      .waitFor();
    await page.screenshot({
      path: resolve(evidencePath, "01-cart.png"),
      fullPage: true,
    });
    await page
      .getByRole("button", { name: "Copy to draft", exact: true })
      .click();
    await page.waitForURL(/\/b2b\/draft-orders\/[^/]+$/);
    const draftId = new URL(page.url()).pathname.split("/").at(-1);
    await page
      .getByRole("button", { name: "Make available / share", exact: true })
      .waitFor();
    await page.screenshot({
      path: resolve(evidencePath, "02-private-native-draft.png"),
      fullPage: true,
    });
    const native = (await s.admin("/admin/b2b/draft-orders/" + draftId))
      .draft_order;
    assert.equal(native.items[0].quantity, source.items[0].quantity);
    receipt.scenarios.push({
      name: "Cart copied through UI into persisted native Draft",
      status: "passed",
      cart_id: source.id,
      draft_id: draftId,
    });
    save();
    await selectNativeDelivery(page);
    await page
      .getByRole("button", { name: "Make available / share", exact: true })
      .click();
    await page.waitForURL(/\/b2b\/sales-proposals\/[^/]+$/);
    offerId = new URL(page.url()).pathname.split("/").at(-1);
    assert.equal(
      (await s.store(s.publicPath(offerId))).proposition.draft_order.id,
      draftId,
    );
    const publishedHeader = page.getByRole("heading", {
      name: /^Sales proposal #/,
    });
    await publishedHeader.waitFor();
    await page.waitForLoadState("networkidle");
    await publishedHeader.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: resolve(evidencePath, "03-published-sales-proposal.png"),
      fullPage: true,
    });
    receipt.scenarios.push({
      name: "Same native Draft shared and visible to customer through real Store API",
      status: "passed",
      offer_id: offerId,
    });
    save();
  } else {
    if (process.env.SUITE_UI_RFQ === "true") {
      await s.admin("/admin/b2b/quote-settings", "POST", {
        merchant_initiated: true,
        customer_initiated: true,
      });
      const cart = await s.cart(3);
      const preview = await s.store(`${s.carts}/${cart.id}/transfer-preview`);
      let result = await s.http(
        "POST",
        `/store/b2b/companies/${s.c}/cart-transfers`,
        {
          cart_id: cart.id,
          intent: "quote",
          expected_fingerprint: preview.fingerprint,
          message: "Synthetic customer browser RFQ precondition",
        },
        s.alice,
        [201, 202],
        { "Idempotency-Key": "browser-rfq-" + cart.id },
      );
      for (let n = 0; result.transfer.status === "processing" && n < 20; n++) {
        await new Promise((resolve) => setTimeout(resolve, 250));
        result = await s.store(
          `/store/b2b/companies/${s.c}/cart-transfers/${result.transfer.id}`,
        );
      }
      assert.equal(result.transfer.status, "completed");
      offerId = result.proposition.id;
      receipt.boundary =
        "Real customer Store API submits RFQ precondition; merchant actions use actual Admin UI. Each completed action is listed separately.";
      await page.goto(base + "/app/b2b/quote-requests/" + offerId);
      await page
        .getByText("Synthetic customer browser RFQ precondition", {
          exact: true,
        })
        .waitFor();
      requestedOnly = await page
        .getByRole("button", { name: "Make available", exact: true })
        .isDisabled();
      if (!requestedOnly) {
        await page
          .getByRole("button", { name: "Make available", exact: true })
          .click();
        await page.getByText("published", { exact: true }).first().waitFor();
        assert.equal(
          (await s.store(s.publicPath(offerId))).proposition.status,
          "published",
        );
        receipt.scenarios.push({
          name: "Customer RFQ published through merchant UI and visible through real customer Store API",
          status: "passed",
        });
        save();
      } else {
        receipt.scenarios.push({
          name: "Requested RFQ and original customer message visible through merchant UI",
          status: "passed",
        });
        receipt.pending = [
          "Prepare offer opens native Draft screen (known initialization error); publication UI not verified",
        ];
        save();
      }
    } else {
      const native = await s.draft(80);
      const publication = await s.admin(
        `/admin/b2b/draft-orders/${native.id}/proposal`,
        "POST",
        { draft_version: native.version },
      );
      offerId = publication.proposition.id;
      receipt.boundary =
        "Real API prepares and publishes a native Draft as precondition; browser verifies merchant messages and document generation/download only.";
      await page.goto(base + "/app/b2b/sales-proposals/" + offerId);
    }
  }
  const text = "Synthetic browser merchant message " + Date.now();
  await page.getByLabel("Write a message").fill(text);
  await page.getByRole("button", { name: "Post message", exact: true }).click();
  await page.getByText(text, { exact: true }).waitFor();
  await page.reload();
  await page.getByText(text, { exact: true }).waitFor();
  await page.getByText(text, { exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({
    path: resolve(evidencePath, "message-persisted.png"),
  });
  receipt.scenarios.push({
    name: "Merchant message persists after reload",
    status: "passed",
  });
  save();
  if (!requestedOnly)
    for (const [format, label] of [
      ["pdf", "PDF"],
      ["xlsx", "Excel"],
    ]) {
      await page.getByRole("combobox", { name: "Document format" }).click();
      await page.getByRole("option", { name: label, exact: true }).click();
      const generated = page.waitForResponse(
        (response) =>
          response.request().method() === "POST" &&
          response.url().endsWith("/documents"),
      );
      await page
        .getByRole("button", { name: "Generate document", exact: true })
        .click();
      assert.ok([200, 201].includes((await generated).status()));
      await page
        .getByText(new RegExp(format.toUpperCase() + " · Revision"))
        .first()
        .waitFor();
      const row = page
        .locator("li")
        .filter({ hasText: new RegExp(format.toUpperCase() + " · Revision") })
        .first();
      const downloading = page.waitForEvent("download");
      await row.getByRole("button", { name: "Download", exact: true }).click();
      const download = await downloading;
      const output = resolve(evidencePath, "published-offer." + format);
      await download.saveAs(output);
      assert.equal(await download.failure(), null);
      receipt.scenarios.push({
        name: format.toUpperCase() + " generated and downloaded through UI",
        status: "passed",
      });
      save();
    }
  await page.screenshot({
    path: resolve(evidencePath, "04-documents-and-message.png"),
    fullPage: true,
  });
  if (process.env.SUITE_UI_OFFER_ONLY === "true") {
    await page.goto(base + "/app/b2b/quote-requests");
    await page
      .getByRole("heading", { name: "Quote requests", exact: true })
      .waitFor();
    await page.locator("tbody tr").first().click();
    await page.getByRole("heading", { name: /^Quote request #/ }).waitFor();
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: resolve(evidencePath, "quotation-request-detail.png"),
    });
    await page.goto(base + "/app/manta-documents");
    await page
      .getByRole("heading", { name: "Documents", exact: true })
      .waitFor();
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: resolve(evidencePath, "documents-list.png"),
    });
  }
  receipt.status = requestedOnly ? "partial" : "passed";
  if (requestedOnly) process.exitCode = 2;
} catch (error) {
  receipt.status = "failed";
  receipt.failure = error.message;
  if (page)
    await page.screenshot({
      path: resolve(evidencePath, "COMMERCE_FAILED.png"),
      fullPage: true,
    });
  throw error;
} finally {
  receipt.finished_at = new Date().toISOString();
  save();
  await browser.close();
}
