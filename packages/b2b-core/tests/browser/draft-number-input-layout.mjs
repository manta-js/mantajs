// Run with the composed host CSS and an explicitly provisioned browser.
// This renders the actual snapshot declaration with React, Medusa clx and icons.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import ts from "typescript";

const root = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../..",
);
const filename =
  process.env.QUANTITY_LAYOUT_SOURCE ||
  path.join(root, "packages/b2b-core/src/admin/commerce/draft-source.mjs");
const sourceBytes = await readFile(filename, "utf8");
const source = ts.createSourceFile(
  filename,
  sourceBytes,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.JS,
);
const declarations = source.statements
  .filter(ts.isVariableStatement)
  .flatMap((statement) => [...statement.declarationList.declarations])
  .filter((declaration) => declaration.name.getText(source) === "NumberInput");
assert.equal(declarations.length, 1, "Select the real NumberInput declaration");
const declaration = declarations[0].getText(source);
const css = await readFile(process.env.QUANTITY_HOST_CSS, "utf8");
const out = process.env.QUANTITY_LAYOUT_OUTPUT;
await mkdir(out, { recursive: true });
const sha = (value) => createHash("sha256").update(value).digest("hex");
const report = {
  source: {
    path: filename,
    sha256: sha(sourceBytes),
    declaration_sha256: sha(declaration),
  },
  css: { path: process.env.QUANTITY_HOST_CSS, sha256: sha(css) },
  scope:
    "Actual extracted component, real React/Medusa helpers, exact composed host CSS; not an integrated order save/reload test",
  cases: [],
};
const bundle = await build({
  stdin: {
    contents: `
    import React, {forwardRef, useState} from 'react';
    import {createRoot} from 'react-dom/client';
    import {jsx, jsxs} from 'react/jsx-runtime';
    import {clx} from '@medusajs/ui';
    import {Minus, Plus} from '@medusajs/icons';
    const ${declaration};
    function App() {
      const [value, onChange] = useState(1);
      return jsx(NumberInput, {value, onChange, size: window.quantitySize, className:'w-full'});
    }
    createRoot(document.getElementById('root')).render(jsx(App, {}));
  `,
    resolveDir: root,
    loader: "js",
  },
  bundle: true,
  write: false,
  platform: "browser",
  format: "iife",
  define: { "process.env.NODE_ENV": '"production"' },
});
const browserRequire = createRequire(process.env.QUANTITY_BROWSER_PACKAGE);
const { chromium } = browserRequire("playwright-core");

test("quantity 123 and both controls fit the narrow host after typing and blur", async () => {
  const browser = await chromium.launch({
    executablePath: process.env.QUANTITY_BROWSER_EXECUTABLE,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const failures = [];
  try {
    for (const size of ["base", "small"]) {
      const page = await browser.newPage({
        viewport: { width: 420, height: 180 },
      });
      await page.route("**/*", (route) => route.abort());
      await page.setContent(
        '<!doctype html><html><body><div id="root" style="width:113.203125px;margin:32px"></div></body></html>',
      );
      await page.addStyleTag({ content: css });
      await page.evaluate((value) => {
        window.quantitySize = value;
      }, size);
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      const input = page.getByRole("spinbutton");
      await input.waitFor();
      const geometry = () =>
        input.evaluate((element) => {
          const rect = (node) => {
            const r = node.getBoundingClientRect();
            return { x: r.x, y: r.y, width: r.width, right: r.right };
          };
          const parent = element.parentElement;
          const style = getComputedStyle(element);
          const canvas = document.createElement("canvas").getContext("2d");
          canvas.font = style.font;
          return {
            value: element.value,
            input: rect(element),
            parent: rect(parent),
            buttons: [...parent.querySelectorAll("button")].map(rect),
            minWidth: style.minWidth,
            color: style.color,
            opacity: style.opacity,
            textWidth: canvas.measureText(element.value).width,
            nativeClientWidth: element.clientWidth,
            appearance: style.appearance,
            contentWidth:
              element.getBoundingClientRect().width -
              parseFloat(style.paddingLeft) -
              parseFloat(style.paddingRight) -
              parseFloat(style.borderLeftWidth) -
              parseFloat(style.borderRightWidth),
          };
        });
      const states = [];
      await input.fill("123");
      await input.press("Tab");
      states.push({ scenario: "fill-and-blur", ...(await geometry()) });
      await page.screenshot({
        path: path.join(out, `${size}-fill-and-blur.png`),
      });
      await input.fill("");
      await input.press("ControlOrMeta+A");
      await input.pressSequentially("123");
      await input.press("Tab");
      states.push({ scenario: "sequential-and-blur", ...(await geometry()) });
      await page.screenshot({
        path: path.join(out, `${size}-sequential-and-blur.png`),
      });
      await page
        .getByRole("button", { name: "Increase by 1", exact: true })
        .click();
      assert.equal(await input.inputValue(), "124");
      await page
        .getByRole("button", { name: "Decrease by 1", exact: true })
        .click();
      assert.equal(await input.inputValue(), "123");
      await input.focus();
      await input.press("ArrowUp");
      assert.equal(await input.inputValue(), "124");
      await input.press("ArrowDown");
      assert.equal(await input.inputValue(), "123");
      report.cases.push({ size, states, buttonsAndKeyboard: "passed" });
      for (const state of states) {
        try {
          assert.equal(state.value, "123");
          assert.ok(
            state.input.x >= state.parent.x - 0.1,
            "input starts inside parent",
          );
          assert.ok(
            state.input.right <= state.parent.right + 0.1,
            "input ends inside parent",
          );
          assert.ok(
            state.contentWidth >= state.textWidth,
            "all three digits fit input content",
          );
          for (const button of state.buttons) {
            assert.ok(
              button.x >= state.parent.x - 0.1 &&
                button.right <= state.parent.right + 0.1,
              "button fully inside parent",
            );
            assert.ok(
              button.width >= (size === "base" ? 32 : 28) - 0.1,
              "button keeps intended size",
            );
          }
        } catch (error) {
          failures.push(`${size}/${state.scenario}: ${error.message}`);
        }
      }
      await page.close();
    }
    report.failures = failures;
    report.status = failures.length ? "failed" : "passed";
    assert.deepEqual(failures, []);
  } finally {
    await browser.close();
    await writeFile(
      path.join(out, "RESULT.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
  }
});
