import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { createContext, createElement, useContext } from "react";
import { renderToPipeableStream } from "react-dom/server";

// The generated module owns its native SDK context. Exercise the consumer's
// lazy-loading boundary without substituting a second source-runtime provider.
// Real native tables and browser layout are qualified by the integrated recipe.
test("proposal document mounts native reads in the generated screen's own scoped runtime", async () => {
  const file = new URL("../src/admin/shared/components/proposal-document.tsx", import.meta.url);
  const nativeRequire = createRequire(file);
  const Scope = createContext<Record<string, string> | null>(null);
  const calls: string[] = [];
  const exports: Record<string, any> = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText, {
    exports,
    require(id: string) {
      calls.push(id);
      if (id === "@mantajs/core/admin-draft-host") return {
        NativeDraftDetailHost: ({ children, heading, mainAfter, sidebarAfter, summaryAfter }: any) =>
          createElement("section", {}, heading, children, summaryAfter, mainAfter, sidebarAfter),
      };
      if (id === "../commerce/screens.js") return {
        NegotiationRuntime: ({ children, ...scope }: any) => createElement(Scope.Provider, { value: scope }, children),
        screens: { draftDetail: { Component: () => {
          const scope = useContext(Scope);
          assert.ok(scope, "Native screen requires the provider exported by its own module");
          return createElement("div", { "data-native-draft": scope.draftId }, scope.negotiationId, " ", scope.base);
        } } },
      };
      return nativeRequire(id);
    },
  });
  const markup = await new Promise<string>((resolve, reject) => {
    const output = new PassThrough();
    let html = "";
    output.on("data", chunk => { html += chunk.toString(); });
    output.on("end", () => resolve(html));
    output.on("error", reject);
    const stream = renderToPipeableStream(createElement(exports.ProposalDocument, {
      negotiationId: "proposal_authorized_company",
      draftId: "native_draft_42",
      base: "/b2b/sales-proposals/proposal_authorized_company",
      heading: createElement("h1", {}, "Sales proposal #42"),
      mainAfter: createElement("div", {}, createElement("p", {}, "Messages"), createElement("p", {}, "Please adjust quantity\nKeep <strong>this text</strong> literal")),
      summaryAfter: createElement("button", {}, "Convert to order"),
      sidebarAfter: createElement("p", {}, "Versions"),
    }), {
      onAllReady() { stream.pipe(output); },
      onError: reject,
    });
  });
  assert.match(markup, /data-native-draft="native_draft_42"/);
  assert.match(markup, /proposal_authorized_company/);
  assert.match(markup, /Messages/);
  assert.match(markup, /Please adjust quantity\nKeep &lt;strong&gt;this text&lt;\/strong&gt; literal/);
  assert.doesNotMatch(markup, /<strong>this text<\/strong>/);
  assert.match(markup, /Versions/);
  assert.match(markup, /Convert to order/);
  assert.ok(calls.includes("../commerce/screens.js"));
});
