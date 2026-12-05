import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const [fixturePath, ev] = process.argv.slice(2);
const f = JSON.parse(readFileSync(fixturePath));
const { chromium } = createRequire(process.env.SUITE_PLAYWRIGHT_PACKAGE)(
  "@playwright/test",
);
const receipt = {
  status: "running",
  scenarios: [],
  boundary:
    "All actual plugins registered and migrated in a separate synthetic clone database. UI rendering/configuration capture only; no bank receipt, sale, shipment or consignment operation created.",
};
const save = () =>
  writeFileSync(
    resolve(ev, "LEGACY_BROWSER.json"),
    JSON.stringify(receipt, null, 2),
  );
const b = await chromium.launch({
  executablePath: process.env.SUITE_CHROMIUM,
  args: ["--no-sandbox"],
});
let p;
try {
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  p.setDefaultTimeout(20000);
  await p.goto("http://127.0.0.1:9978/app/login");
  await p.locator("input[name=email]").fill(f.merchant.email);
  await p.locator("input[type=password]").fill(f.merchant.password);
  await p.getByRole("button", { name: /Continue/ }).click();
  await p.waitForURL((u) => !u.pathname.endsWith("/login"));
  for (const [plugin, path, heading] of [
    ["bank-transfer", "bank-transfer-settings", "Bank transfer"],
    ["company-payment-options", "payment-terms", "Payment terms"],
    ["weight-shipping", "weight-shipping", "Weight shipping"],
    ["consignment", "consignment", "Consignment"],
  ]) {
    try {
      await p.goto("http://127.0.0.1:9978/app/" + path);
      await Promise.race([
        p
          .getByRole("heading", { name: heading, exact: true })
          .first()
          .waitFor(),
        p
          .getByText(
            "An unexpected error occurred while rendering this page.",
            { exact: true },
          )
          .waitFor()
          .then(() => {
            throw new Error("Actual Admin ErrorBoundary");
          }),
      ]);
      await p.waitForLoadState("networkidle");
      assert.equal(
        await p.getByRole("alert").count(),
        0,
        "Visible application error",
      );
      if (plugin === "bank-transfer") {
        const input = p.locator("#bank-transfer-instructions");
        const original = await input.inputValue();
        const instructions =
          "Synthetic offline transfer instructions: use the order reference. No real bank account or transfer.";
        await input.fill(instructions);
        await p
          .getByRole("button", { name: "Save settings", exact: true })
          .click();
        await p
          .getByText("Bank transfer settings saved", { exact: true })
          .waitFor();
        await p.reload();
        await p.waitForFunction(
          (value) =>
            document.querySelector("#bank-transfer-instructions")?.value ===
            value,
          instructions,
        );
        assert.equal(await input.inputValue(), instructions);
        await p.screenshot({
          path: resolve(ev, "bank-transfer-configured.png"),
        });
        await input.fill(original);
        await p
          .getByRole("button", { name: "Save settings", exact: true })
          .click();
        await p
          .getByText("Bank transfer settings saved", { exact: true })
          .waitFor();
        await p.reload();
        await p.waitForFunction(
          (value) =>
            document.querySelector("#bank-transfer-instructions")?.value ===
            value,
          original,
        );
        assert.equal(await input.inputValue(), original);
        receipt.scenarios.push({
          name: "Bank instructions saved, reloaded and restored through UI",
          status: "passed",
        });
      }
      if (plugin === "company-payment-options") {
        const select = p.getByLabel("Payment provider", { exact: true });
        const provider = await select
          .locator("option")
          .evaluateAll((options) => options.map((o) => o.value).find(Boolean));
        assert.ok(provider, "Actual installed payment provider required");
        await p
          .getByLabel("Option code", { exact: true })
          .fill("synthetic_ui_payment");
        await p
          .getByLabel("Option name", { exact: true })
          .fill("Synthetic offline payment");
        await select.selectOption(provider);
        await p
          .getByRole("button", { name: "Add or replace option", exact: true })
          .click();
        await p
          .getByText("Catalog saved. Accepted orders retain their terms.", {
            exact: true,
          })
          .waitFor();
        await p.reload();
        await p
          .getByText("Synthetic offline payment · synthetic_ui_payment", {
            exact: true,
          })
          .first()
          .waitFor();
        receipt.payment_provider_id = provider;
        receipt.scenarios.push({
          name: "Payment catalog configuration saved and reloaded through UI",
          status: "passed",
        });
      }
      if (plugin === "weight-shipping") {
        await p
          .getByRole("button", { name: "Remove weight range 2", exact: true })
          .click();
        await p.locator("#name").fill("Synthetic UI France tariff");
        await p.locator("#zone-name-0").fill("France synthetic");
        await p.locator("#zone-countries-0").fill("fr");
        await p.locator("#band-0-0-min").fill("0");
        await p.locator("#band-0-0-max").fill("100000");
        await p.locator("#band-0-0-amount").fill("12");
        const created = p.waitForResponse(
          (r) =>
            r.request().method() === "POST" &&
            r.url().endsWith("/weight-shipping/rate-cards"),
        );
        await p
          .getByRole("button", { name: "Create rate card", exact: true })
          .click();
        const response = await created;
        assert.equal(response.status(), 201);
        receipt.weight_rate_card_created_response = (await response.json()).rate_card;
        await p
          .getByRole("button", { name: "Publish and activate", exact: true })
          .first()
          .click();
        await p
          .getByText(
            "Version published and activated for future calculations.",
            { exact: true },
          )
          .waitFor();
        await p.reload();
        await p.locator("#card").click();
        await p
          .getByRole("option", {
            name: "Synthetic UI France tariff",
            exact: true,
          })
          .click();
        await p
          .getByText(/Version .*Active/)
          .first()
          .waitFor();
        receipt.weight_published_ui_after_reload = true;
        receipt.scenarios.push({
          name: "Weight tariff created and published through UI; native checkout calculation not asserted",
          status: "passed",
        });
      }
      if (plugin === "consignment") {
        const companies = await p.request.get(
          "http://127.0.0.1:9978/admin/b2b/companies",
        );
        assert.equal(companies.status(), 200);
        const company = (await companies.json()).companies[0];
        assert.ok(company?.id);
        const loc = await p.request.post(
          "http://127.0.0.1:9978/admin/stock-locations",
          { data: { name: "Synthetic UI Consignment Store" } },
        );
        assert.equal(loc.status(), 200);
        const location = (await loc.json()).stock_location;
        const attach = await p.request.post(
          "http://127.0.0.1:9978/admin/consignment/stores",
          { data: { company_id: company.id, stock_location_id: location.id } },
        );
        assert.ok(
          attach.ok(),
          "Actual consignment attachment API prerequisite",
        );
        receipt.consignment_api_precondition = {
          company_id: company.id,
          stock_location_id: location.id,
        };
        await p.reload();
        await p
          .getByText("Synthetic UI Consignment Store", { exact: true })
          .first()
          .waitFor();
        receipt.scenarios.push({
          name: "API-preseeded actual consignment store visible in Admin; no sale created",
          status: "passed",
        });
      }
      await p.screenshot({ path: resolve(ev, plugin + "-admin.png") });
      writeFileSync(
        resolve(ev, plugin + "-aria.txt"),
        await p.locator("body").ariaSnapshot(),
      );
      receipt.scenarios.push({
        name: plugin + " actual Admin page renders",
        status: "passed",
        viewport: { width: 1440, height: 1000 },
        caption:
          "Synthetic " +
          plugin +
          " Admin configuration/list state; no business operation created.",
      });
    } catch (e) {
      receipt.scenarios.push({
        name: plugin + " actual Admin page renders",
        status: "failed",
        error: e.message,
      });
      await p.screenshot({ path: resolve(ev, plugin + "-FAILED.png") });
      writeFileSync(
        resolve(ev, plugin + "-FAILED-aria.txt"),
        await p.locator("body").ariaSnapshot(),
      );
    }
    save();
  }
  assert.equal(
    receipt.scenarios.filter((x) => x.status === "failed").length,
    0,
  );
  receipt.status = "passed";
} catch (e) {
  receipt.status = "failed";
  receipt.failure = e.message;
  throw e;
} finally {
  save();
  await b.close();
}
