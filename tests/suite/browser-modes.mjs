import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { suiteClient } from "./client.mjs";
const [fixture, ev] = process.argv.slice(2);
const s = await suiteClient(fixture, resolve(ev, "MODE_PRECONDITIONS.json"));
const previous = (await s.admin("/admin/b2b/settings/commerce")).commerce.mode;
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
    "Actual Manta Dashboard settings, native merchant login and persisted Core settings; previous mode restored through UI.",
};
let p;
try {
  p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  p.setDefaultTimeout(20000);
  await p.goto("http://127.0.0.1:9978/app/login");
  await p.locator("input[name=email]").fill(s.fixture.merchant.email);
  await p.locator("input[type=password]").fill(s.fixture.merchant.password);
  await p.getByRole("button", { name: /Continue|Log in|Sign in/i }).click();
  await p.waitForURL((u) => !u.pathname.endsWith("/login"));
  await p.goto("http://127.0.0.1:9978/app/settings/commerce");
  for (const [mode, label] of [
    ["mixed", "B2C and B2B"],
    ["b2b_only", "B2B only"],
  ]) {
    await p.getByRole("radio", { name: label, exact: true }).click();
    const button = p.getByRole("button", { name: "Save", exact: true });
    if (await button.isEnabled()) {
      const saved = p.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          r.url().endsWith("/admin/b2b/settings/commerce"),
      );
      await button.click();
      assert.equal((await saved).status(), 200);
    }
    await p.reload();
    assert.equal(
      await p.getByRole("radio", { name: label, exact: true }).isChecked(),
      true,
    );
    assert.equal(
      (await s.admin("/admin/b2b/settings/commerce")).commerce.mode,
      mode,
    );
    for (const [device, viewport] of [
      ["desktop", { width: 1440, height: 1000 }],
      ["mobile", { width: 390, height: 844 }],
    ]) {
      await p.setViewportSize(viewport);
      await p.screenshot({
        path: resolve(ev, device + "-settings-" + mode + ".png"),
      });
    }
    receipt.scenarios.push({
      name:
        "Manta " +
        mode +
        " setting saved and persisted, actual desktop/mobile settings screenshots",
      status: "passed",
    });
  }
  await p
    .getByRole("radio", {
      name: previous === "mixed" ? "B2C and B2B" : "B2B only",
      exact: true,
    })
    .click();
  const restore = p.getByRole("button", { name: "Save", exact: true });
  if (await restore.isEnabled()) {
    const done = p.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().endsWith("/admin/b2b/settings/commerce"),
    );
    await restore.click();
    assert.equal((await done).status(), 200);
  }
  receipt.status = "passed";
} catch (e) {
  receipt.status = "failed";
  receipt.failure = e.message;
  if (p) {
    await p.screenshot({ path: resolve(ev, "MODES_FAILED.png") });
    writeFileSync(
      resolve(ev, "MODES_FAILED_ARIA.txt"),
      await p.locator("body").ariaSnapshot(),
    );
  }
  throw e;
} finally {
  writeFileSync(
    resolve(ev, "MODE_BROWSER.json"),
    JSON.stringify(receipt, null, 2),
  );
  await b.close();
}
