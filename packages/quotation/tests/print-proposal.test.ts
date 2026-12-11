import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import vm from "node:vm";
import ts from "typescript";

const translations = JSON.parse(readFileSync(new URL("../src/admin/i18n/index.ts",import.meta.url),"utf8").replace(/^export default /,"").trim().replace(/;$/, ""));
function print(dto: Record<string, any>, kind = "quote-requests", language = "en") {
  const file = new URL(
    "../src/admin/shared/components/print-proposal.tsx",
    import.meta.url,
  );
  const nativeRequire = createRequire(file);
  const exports: any = {};
  const sandbox = vm.createContext({
    exports,
    Date,
    require(name: string) {
      if (name === "react-i18next") return {useTranslation:()=>({t:(key:string,fallback:string)=>key.split(".").reduce((row:any,part:string)=>row?.[part],translations[language].translation)??fallback})};
      if (name === "react-router-dom")
        return { useParams: () => ({ negotiation_id: dto.id }) };
      if (name === "../lib/api")
        return {
          ...nativeRequire(name),
          useResource: () => ({ data: { proposition: dto } }),
        };
      return nativeRequire(name);
    },
  });
  vm.runInContext(
    ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    sandbox,
  );
  return renderToStaticMarkup(createElement(exports.PrintProposal, { kind }));
}
const snapshot = {
  items: [
    {
      id: "published_item",
      title: "Published lines",
      quantity: 1,
      unit_price: 10,
      total: 10,
    },
  ],
  currency_code: "eur",
  item_subtotal: 10,
  shipping_total: 0,
  tax_total: 0,
  total: 10,
};
const base = {
  id: "proposal_a",
  company_id: "company_a",
  company: { name: "Company A" },
  published_snapshot: snapshot,
};

test("initial RFQ prints its request snapshot without claiming a published offer or inventing a revision", () => {
  const html = print({
    ...base,
    status: "requested",
    revision: null,
    published_revision: null,
  });
  assert.match(html, /Quote request proposal_a/);
  assert.match(html, /Request snapshot/);
  assert.match(html, /Not a published offer/);
  assert.match(html, /Published lines/);
  assert.match(html, /Print \/ save PDF/);
  assert.doesNotMatch(
    html,
    /Sales proposal|Published revision|Last published offer|Commercial offer|Valid until/,
  );
});
test("a published RFQ prints the published number and only its published commercial values", () => {
  const html = print({
    ...base,
    status: "draft",
    revision: 4,
    published_revision: 3,
    expires_at: "2099-12-10T12:34:56.789Z",
    draft_order: { items: [{ title: "Private unpublished lines" }] },
  });
  assert.match(html, /Quote request proposal_a/);
  assert.match(html, /Last published offer/);
  assert.match(html, /Published revision 3/);
  assert.match(html, /Commercial offer/);
  assert.match(html, /Valid until:/);
  assert.match(html, /2099/);
  assert.match(html, /Published lines/);
  assert.doesNotMatch(
    html,
    /Private unpublished lines|Request snapshot|Not a published offer|Published revision 4/,
  );
});
test("the existing print DTO revision is the published revision during a private edit", () => {
  const html = print({ ...base, status: "draft", revision: 2 });
  assert.match(html, /Last published offer/);
  assert.match(html, /Published revision 2/);
});
test("Sales Proposals keeps its domain title and an explicitly numbered publication", () => {
  const html = print(
    { ...base, revision: 5, status: "published" },
    "sales-proposals",
  );
  assert.match(html, /Sales proposal proposal_a/);
  assert.match(html, /Last published offer/);
  assert.match(html, /Published revision 5/);
  assert.doesNotMatch(html, /Quote request|Request snapshot|Valid until/);
});
test("missing or invalid publication numbers and expiry dates do not produce invented print metadata", () => {
  for (const revision of [undefined, null, 0, -1, 1.5, "3"]) {
    const html = print({ ...base, revision, expires_at: "invalid" });
    assert.doesNotMatch(
      html,
      /Published revision|Last published offer|Valid until|Invalid Date/,
    );
  }
});

test("the printable offer uses French interface copy without changing publication semantics",()=>{
 const html=print({...base,status:"published",revision:2},"quote-requests","fr")
 assert.match(html,/Dernière offre publiée/);assert.match(html,/Révision publiée 2/);assert.match(html,/Imprimer \/ enregistrer en PDF/)
 assert.match(html,/Ce document n’est pas une facture/)
})
