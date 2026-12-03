/** Component contract only: actual Medusa FocusModal + actual shared combobox.
 * No business API or server persistence is represented by this browser test. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const { chromium } = createRequire(path.join(root, "package.json"))("@playwright/test");
for (const source of ["packages/core/src/admin/components/native-combobox.tsx", "packages/dashboard/src/components/inputs/combobox/combobox.tsx"]) {
  const bundle = await build({ plugins: process.env.COMBOBOX_BASELINE === "1" ? [{ name: "exact-baseline-source", setup(build) {
    build.onLoad({ filter: /(?:native-combobox|combobox)\.tsx$/ }, (args) => ({
      contents: execFileSync("git", ["show", `c8285d7^:${path.relative(root, args.path)}`], { cwd: root, encoding: "utf8" }), loader: "tsx",
    }));
  } }] : [], stdin: { resolveDir: root, loader: "tsx", contents: `
    import React, {useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import {FocusModal} from '@medusajs/ui';
    import {Combobox} from './${source}';
    function App(){ const [open,setOpen]=useState(true), [value,setValue]=useState([]), [groups,setGroups]=useState([]), [mounted,setMounted]=useState(true);
      window.unmountSelectors=()=>setMounted(false);
      return <><output data-testid="closed">{String(!open)}</output><output data-testid="selected">{value.join(',')}</output>
      <FocusModal open={open} onOpenChange={setOpen}><FocusModal.Content><FocusModal.Title>Merchant form</FocusModal.Title>
      {mounted && <><Combobox aria-label="Companies" value={value} onChange={setValue} displayMode="chips" options={[{value:'a',label:'Company A'},{value:'b',label:'Company B'}]} /><Combobox aria-label="Company groups" value={groups} onChange={setGroups} displayMode="chips" options={[{value:'group',label:'Group A'}]} /></>}
      </FocusModal.Content></FocusModal></>; }
    createRoot(document.getElementById('root')).render(<App/>);
  ` }, bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' } });
  const browser = await chromium.launch({ executablePath: process.env.COMBOBOX_BROWSER_EXECUTABLE, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><html><body><div id="root"></div></body></html>');
    const instrument = () => {
      const add = window.addEventListener.bind(window), remove = window.removeEventListener.bind(window);
      window.selectorListeners = new Set();
      window.addEventListener = (type, listener, options) => { if (type === "keydown" && options === true) window.selectorListeners.add(listener); return add(type, listener, options); };
      window.removeEventListener = (type, listener, options) => { if (type === "keydown" && options === true) window.selectorListeners.delete(listener); return remove(type, listener, options); };
    };
    await page.evaluate(instrument);
    await page.addInitScript(instrument);
    const initialListeners = await page.evaluate(() => window.selectorListeners.size);
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const field = page.getByRole("combobox", { name: "Companies", exact: true });
    await field.waitFor();
    await field.fill("Company A");
    await page.getByRole("option", { name: "Company A", exact: true }).waitFor();
    await field.press("Enter");
    assert.equal(await page.getByTestId("selected").textContent(), "a");
    assert.equal(await field.getAttribute("aria-expanded"), "true", "The popup must still be open before Escape");
    await field.press("Escape");
    assert.equal(await page.getByTestId("closed").textContent(), "false", "Escape must close only the combobox popup");
    assert.equal(await field.getAttribute("aria-expanded"), "false");
    const groups = page.getByRole("combobox", { name: "Company groups", exact: true });
    await groups.fill("Group A");
    await page.getByRole("option", { name: "Group A", exact: true }).waitFor();
    await groups.press("Enter");
    assert.equal(await groups.getAttribute("aria-expanded"), "true");
    await groups.press("Escape");
    assert.equal(await groups.getAttribute("aria-expanded"), "false");
    assert.equal(await field.getAttribute("aria-expanded"), "false", "Closing the second picker must not reopen the first");
    assert.equal(await page.getByTestId("selected").textContent(), "a");
    assert.equal(await page.getByTestId("closed").textContent(), "false");
    await groups.press("Escape");
    assert.equal(await page.getByTestId("closed").textContent(), "true", "A second Escape retains the native form-close behavior");
    assert.equal(await page.evaluate(() => window.selectorListeners.size), initialListeners, "Closed popovers remove their window handlers");
    await page.reload();
    await page.setContent('<!doctype html><html><body><div id="root"></div></body></html>');
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const remounted = page.getByRole("combobox", { name: "Companies", exact: true });
    await remounted.fill("Company A");
    await page.getByRole("option", { name: "Company A", exact: true }).waitFor();
    await page.evaluate(() => window.unmountSelectors());
    await page.getByRole("combobox").first().waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => window.selectorListeners.size), initialListeners, "Unmount removes the active picker Escape listener");
    await page.keyboard.press("Escape");
    assert.equal(await page.getByTestId("closed").textContent(), "true", "Unmounting an open picker must leave native Escape working");
    console.log(`PASS ${source}: selection persists; popup Escape stays in the merchant form`);
  } finally { await browser.close(); }
}
