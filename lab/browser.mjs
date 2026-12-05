import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import path from "node:path";
export async function browserProof(state, output) {
  const backend = `http://127.0.0.1:${state.backendPort}`;
  const fixture = await fetch(backend + "/demo/config").then((r) => r.json());
  const { token } = await fetch(backend + "/auth/customer/emailpass", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(fixture.alice),
  }).then((r) => r.json());
  assert.ok(token, "Synthetic customer authentication must succeed");
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    for (const width of [1440, 390]) {
      const c = await browser.newContext({ viewport: { width, height: 1000 } });
      const p = await c.newPage();
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(
        `http://127.0.0.1:${state.frontPort}/starters/${state.id}/`,
        { waitUntil: "networkidle" },
      );
      await p.waitForFunction(
        () =>
          document
            .querySelector('#login input[name="email"]')
            ?.value?.includes("@") &&
          !document.querySelector("#login button")?.disabled,
      );
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      await p.locator("#login button").click();
      await p.waitForSelector("#logout");
      await p.waitForFunction(
        () => document.querySelectorAll("[data-add]").length > 0,
      );
      const modes = await p
        .locator("#context option")
        .evaluateAll((els) => els.map((e) => e.value));
      assert.equal(
        modes.includes("personal"),
        !["reseller-portal", "professional-supplier"].includes(state.id),
      );
      assert.deepEqual(errors, []);
      const companyId = Object.values(fixture.company_ids).find((id) =>
        modes.includes(id),
      );
      assert.ok(companyId, "A company context must be available");
      const checkouts = [];
      for (const selected of [
        companyId,
        ...(modes.includes("personal") ? ["personal"] : []),
      ]) {
        await p.locator("#context").selectOption(selected);
        await p.waitForFunction(
          () => !document.querySelector("#context")?.disabled,
        );
        await p.locator("[data-add]").first().click();
        await p.locator("[data-quantity]").first().waitFor();
        await p.waitForFunction(
          () => !document.querySelector("#context")?.disabled,
        );
        const quantity = p.locator("[data-quantity]").first();
        const increased = Number(await quantity.inputValue()) + 1;
        await quantity.fill(String(increased));
        await quantity.press("Tab");
        await p.waitForFunction(
          () => !document.querySelector("#context")?.disabled,
        );
        if (await p.locator('[name="order_email"]').count())
          await p.locator('[name="order_email"]').fill("checkout@example.test");
        if (await p.locator('[name="delivery_phone"]').count())
          await p.locator('[name="delivery_phone"]').fill("+33123456789");
        await p.locator("#calculate-delivery").click();
        await p.locator("#shipping-option").waitFor();
        await p.waitForFunction(
          () => !document.querySelector("#context")?.disabled,
        );
        const completedResponse = p.waitForResponse(
          (r) =>
            new URL(r.url()).pathname.endsWith("/complete") &&
            r.request().method() === "POST",
        );
        await p.locator("#checkout .checkout-button").click();
        const response = await completedResponse;
        assert.equal(response.status(), 200);
        const completed = await response.json();
        assert.ok(
          completed.order?.id,
          "Checkout must return a persisted native Order",
        );
        await p
          .getByRole("status")
          .filter({ hasText: "enregistrée" })
          .waitFor();
        const prefix =
          selected === "personal"
            ? "/store"
            : `/store/b2b/companies/${selected}`;
        const persisted = await fetch(
          `${backend}${prefix}/orders/${completed.order.id}`,
          {
            headers: {
              authorization: `Bearer ${token}`,
              "x-publishable-api-key": fixture.publishable_key,
            },
          },
        );
        assert.equal(persisted.status, 200);
        const { order } = await persisted.json();
        assert.equal(order.id, completed.order.id);
        if (selected !== "personal")
          assert.equal(
            order.b2b_context?.company_id ??
              order.metadata?.b2b_context?.company_id,
            selected,
          );
        checkouts.push({
          context: selected === "personal" ? "personal" : "company",
          order_id: order.id,
        });
      }
      assert.deepEqual(errors, []);
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      await p.screenshot({
        path: path.join(output, state.id + "-" + width + ".png"),
        fullPage: true,
      });
      results.push({
        width,
        result: "passed",
        contexts: modes.length,
        checkouts,
      });
      await c.close();
    }
  } finally {
    await browser.close();
  }
  await fs.writeFile(
    path.join(output, state.id + "-browser.json"),
    JSON.stringify(results, null, 2),
  );
  return results;
}
