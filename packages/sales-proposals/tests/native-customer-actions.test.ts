import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

test("bound native Customer menu keeps permitted email/shipping without unavailable ownership or billing routes", () => {
  const source = readFileSync(
    new URL("../src/admin/shared/commerce/screens.js", import.meta.url),
    "utf8",
  );
  // Extract the actual function declaration. Its former neighbouring Customer
  // ID component is dead code after Company identity and can be tree-shaken.
  const parsed = ts.createSourceFile("screens.js", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const headers = parsed.statements.filter(statement => ts.isVariableStatement(statement) && statement.declarationList.declarations.some(declaration => ts.isIdentifier(declaration.name) && declaration.name.text === "Header"));
  assert.equal(headers.length, 1, "Review the native Company header if its declaration changes");
  const code = ts.createPrinter().printNode(ts.EmitHint.Unspecified, headers[0], parsed);
  const jsx = (type: any, props: any) => ({ type, props });
  const context: Record<string, any> = {};
  let canUpdate = true;
  for (const [symbol] of code.matchAll(
    /\b(?:jsx|jsxs|Heading|ActionMenu|ArrowPath|FlyingBox|CurrencyDollar|Envelope|usePermissions|useCoreDraftCompanyTranslation|TRANSFER_DRAFT_ORDER_PERMISSIONS|EDIT_DRAFT_ORDER_PERMISSIONS)\d*\b/g,
  )) {
    context[symbol] = /^jsx/.test(symbol)
      ? jsx
      : /^usePermissions\d*$/.test(symbol)
        ? () => ({ hasAllPermissions: () => canUpdate })
        : /^useCoreDraftCompanyTranslation\d*$/.test(symbol)
          ? () => ({ t: (key: string) => key === "fields.company" ? "Company" : key })
          : symbol;
  }
  const sandbox = vm.createContext(context);
  vm.runInContext(code, sandbox);
  const serialized = JSON.stringify(sandbox.Header());
  assert.doesNotMatch(
    serialized,
    /Transfer ownership|transfer-ownership|Edit billing address|billing-address/,
  );
  assert.match(serialized, /Edit shipping address/);
  assert.match(serialized, /Edit email/);
  assert.match(serialized, /Company/);
  canUpdate = false;
  const readonly = JSON.stringify(sandbox.Header());
  assert.match(readonly, /Company/);
  assert.doesNotMatch(readonly, /Edit shipping address|Edit email|Transfer ownership|transfer-ownership|Edit billing address|billing-address/);
});
