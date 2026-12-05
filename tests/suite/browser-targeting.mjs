import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { suiteClient } from "./client.mjs";
const [fixture, ev] = process.argv.slice(2);
const s = await suiteClient(
  fixture,
  resolve(ev, "TARGETING_PRECONDITIONS.json"),
);
const groupName = "Synthetic UI company group";
let groups = await s.admin(
  "/admin/b2b/company-groups?q=" + encodeURIComponent(groupName),
);
if (!groups.company_groups.length)
  await s.admin(
    "/admin/b2b/company-groups",
    "POST",
    { name: groupName, description: "Synthetic browser targeting fixture" },
    201,
  );
const { chromium } = createRequire(process.env.SUITE_PLAYWRIGHT_PACKAGE)(
  "@playwright/test",
);
const b = await chromium.launch({
  executablePath: process.env.SUITE_CHROMIUM,
  args: ["--no-sandbox"],
});
const receipt = {
  status: "running",
  scenarios: [],
  boundary:
    "Real native forms; API prepares a synthetic Company group. Company and group selection use UI; no price or promotion saved.",
};
let p;
try {
  p = await b.newPage({ viewport: { width: 1440, height: 1100 } });
  p.setDefaultTimeout(20000);
  await p.goto("http://127.0.0.1:9978/app/login");
  await p.locator("input[name=email]").fill(s.fixture.merchant.email);
  await p.locator("input[type=password]").fill(s.fixture.merchant.password);
  await p.getByRole("button", { name: /Continue/ }).click();
  await p.waitForURL((u) => !u.pathname.endsWith("/login"));
  for (const [kind, path] of [
    ["prices", "price-lists"],
    ["promotions", "promotions"],
  ]) {
    await p.goto("http://127.0.0.1:9978/app/b2b/" + path + "/create");
    if (kind === "promotions") {
      await p
        .getByRole("radio", { name: "Percentage off order", exact: true })
        .click();
      await p.getByRole("button", { name: "Continue", exact: true }).click();
    } else
      await p
        .getByRole("textbox", { name: "Title", exact: true })
        .fill("Synthetic Company negotiated prices");
    await p
      .getByRole("heading", { name: "Company availability", exact: true })
      .waitFor();
    const company = p.getByRole("button", { name: "Company A", exact: true });
    const group = p.getByRole("button", { name: groupName, exact: true });
    await company.click();
    await group.click();
    assert.match(await company.innerText(), /Selected/);
    assert.match(await group.innerText(), /Selected/);
    await p
      .getByRole("heading", { name: "Company availability", exact: true })
      .scrollIntoViewIfNeeded();
    await p.screenshot({ path: resolve(ev, kind + "-company-targeting.png") });
    writeFileSync(
      resolve(ev, kind + "-form-aria.txt"),
      await p.locator("body").ariaSnapshot(),
    );
    receipt.scenarios.push({
      name: "Native " + kind + " form selects Company and Company group",
      status: "passed",
    });
  }
  receipt.status = "passed";
} catch (e) {
  receipt.status = "failed";
  receipt.failure = e.message;
  if (p) {
    await p.screenshot({ path: resolve(ev, "TARGETING_FAILED.png") });
    writeFileSync(
      resolve(ev, "TARGETING_FAILED_ARIA.txt"),
      await p.locator("body").ariaSnapshot(),
    );
  }
  throw e;
} finally {
  writeFileSync(
    resolve(ev, "TARGETING_BROWSER.json"),
    JSON.stringify(receipt, null, 2),
  );
  await b.close();
}
