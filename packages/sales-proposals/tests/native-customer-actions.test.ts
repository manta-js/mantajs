import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

test("bound native Customer menu keeps permitted email/shipping without unavailable ownership or billing routes", () => {
  const source = readFileSync(
    new URL("../src/admin/shared/commerce/screens.js", import.meta.url),
    "utf8",
  );
  const start = source.indexOf("var Header = () => {");
  const end = source.indexOf("var ID$1 =", start);
  assert.ok(start >= 0 && end > start);
  const code = source.slice(start, end);
  const jsx = (type: any, props: any) => ({ type, props });
  const context: Record<string, any> = {};
  for (const [symbol] of code.matchAll(
    /\b(?:jsx|jsxs|Heading|ActionMenu|ArrowPath|FlyingBox|CurrencyDollar|Envelope|usePermissions|TRANSFER_DRAFT_ORDER_PERMISSIONS|EDIT_DRAFT_ORDER_PERMISSIONS)\d*\b/g,
  )) {
    context[symbol] = /^jsx/.test(symbol)
      ? jsx
      : symbol === "usePermissions"
        ? () => ({ hasAllPermissions: () => true })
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
});
