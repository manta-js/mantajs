import { chromium } from "playwright";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const states = JSON.parse(
  await fs.readFile("artifacts/starters/runtimes.json", "utf8"),
);
const browser = await chromium.launch({ headless: true });
const receipts = [];
try {
  for (const s of states.filter(
    (s) => !process.env.STARTER_ID || s.id === process.env.STARTER_ID,
  )) {
    for (const width of [1440, 390]) {
      const credentials=JSON.parse(await fs.readFile("artifacts/b2b-core-v2/preview-state.json","utf8"));
      const c = await browser.newContext({ viewport: { width, height: 1000 },...(process.env.STARTER_GATEWAY ? {httpCredentials:{username:credentials.username,password:credentials.password}} : {}) });
      const p = await c.newPage();
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto((process.env.STARTER_GATEWAY || "http://127.0.0.1:" + s.frontPort) + "/starters/"+s.id+"/", {
        waitUntil: "networkidle",
      });
      await p.waitForSelector("#login");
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
      assert.deepEqual(errors, []);
      await p.locator("#login button").click();
      await p.waitForSelector("#logout");
      await p.waitForFunction(
        () => document.querySelectorAll("[data-add]").length > 0,
      );
      await p.waitForTimeout(300);
      const options = await p
        .locator("#context option")
        .evaluateAll((els) => els.map((e) => e.value));
      if (s.id === "reseller-portal" || s.id === "professional-supplier")
        assert.ok(!options.includes("personal"));
      else assert.ok(options.includes("personal"));
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
      assert.deepEqual(errors, []);
      await p.screenshot({
        path: `artifacts/starters/${s.id}-${width}.png`,
        fullPage: true,
      });
      receipts.push({
        starter: s.id,
        width,
        options: options.length,
        result: "passed",
      });
      await c.close();
      console.log("PASS browser", s.id, width);
    }
  }
} finally {
  await browser.close();
}
await fs.writeFile(
  "artifacts/starters/browser-proof"+(process.env.STARTER_ID ? "-"+process.env.STARTER_ID : "")+".json",
  JSON.stringify(receipts, null, 2),
);
