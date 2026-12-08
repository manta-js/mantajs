import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { createStarter } from "../../scripts/create-b2b-starter.mjs";

async function generatedRequestFixture(
  t,
  response = { ok: true, status: 200, data: { ok: true } },
) {
  const root = await mkdtemp(path.join(os.tmpdir(), "MANTA_TRANSFER_STARTER_"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const packs = {};
  for (const name of [
    "core",
    "bank-transfer",
    "company-payment-options",
    "quotation",
    "sales-proposals",
    "dashboard",
  ]) {
    const file = path.join(root, name + ".tgz");
    await writeFile(file, "manifest-only transport stub");
    packs[(["core", "dashboard", "quotation", "sales-proposals"].includes(name) ? "@mantajs/" : "@b2b/") + name] = file;
  }
  await createStarter("professional-supplier", path.join(root, "app"), {
    packs,
  });
  const text = await readFile(
    path.join(root, "app/storefront/src/main.ts"),
    "utf8",
  );
  const ast = ts.createSourceFile(
    "generated-main.ts",
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const declarations = ast.statements.filter(
    (s) =>
      (ts.isClassDeclaration(s) && s.name?.text === "ApiError") ||
      (ts.isFunctionDeclaration(s) && s.name?.text === "request") ||
      (ts.isVariableStatement(s) &&
        s.declarationList.declarations.some(
          (d) => d.name.getText(ast) === "propositionPanel",
        )),
  );
  assert.equal(
    declarations.length,
    3,
    "execute the generated request/error/panel contract, not a duplicate helper",
  );
  const cartText = await readFile(
    path.join(root, "app/storefront/src/cart-transfer.ts"),
    "utf8",
  );
  const cartAst = ts.createSourceFile(
    "cart-transfer.ts",
    cartText,
    ts.ScriptTarget.Latest,
    true,
  );
  const clear = cartAst.statements.find(
    (s) =>
      ts.isFunctionDeclaration(s) && s.name?.text === "clearTransferredCart",
  );
  assert.ok(clear);
  const source = [
    clear.getText(cartAst).replace(/^export\s+/, ""),
    ...declarations.map((s) => s.getText(ast)),
  ]
    .join("\n")
    .replaceAll(
      "import.meta.env.BASE_URL",
      JSON.stringify("/starters/professional-supplier/"),
    );
  const js = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.None,
    },
  }).outputText;
  const calls = [];
  const context = vm.createContext({
    DOMException,
    URL,
    fetch: async (url, options) => {
      calls.push({ url, options });
      return {
        ok: response.ok,
        status: response.status,
        json: async () => response.data,
      };
    },
    createPropositionPanel: (d) => d,
  });
  vm.runInContext(
    `let generation=4,config={publishable_key:'pk_synthetic'},token='synthetic-customer-token',context='A',cart={id:'source'},cartIds={A:'source',B:'other'},shippingOptions=['old'],shippingOptionId='old',deliveryDraft={city:'old'},notice='',busy=false,loading=false,saveCount=0;
 const save=()=>saveCount++;const render=()=>{};const handle=()=>{};const label=()=>'';const orderPath=()=>'/unused';let orders=[];`,
    context,
  );
  vm.runInContext(
    js +
      '\nglobalThis.callRequest=request;globalThis.panel=propositionPanel;globalThis.inspect=()=>({cart,cartIds,shippingOptions,shippingOptionId,deliveryDraft,notice,saveCount});globalThis.selectNew=()=>{cartIds.A="new";cart={id:"new"}};',
    context,
  );
  return {
    context,
    calls,
    state: () => JSON.parse(JSON.stringify(context.inspect())),
  };
}

test("generated storefront forwards transfer idempotency while retaining current identity and profile URL", async (t) => {
  const f = await generatedRequestFixture(t);
  await f.context.callRequest(
    "/store/b2b/companies/A/cart-transfers",
    "POST",
    { cart_id: "source" },
    undefined,
    {
      "Idempotency-Key": "synthetic-transfer-key-0001",
      Authorization: "forged",
      "x-publishable-api-key": "forged",
    },
  );
  assert.equal(
    f.calls[0].url,
    "/starters/professional-supplier/api/store/b2b/companies/A/cart-transfers",
  );
  const h = f.calls[0].options.headers;
  assert.equal(h["Idempotency-Key"], "synthetic-transfer-key-0001");
  assert.equal(h.Authorization, "Bearer synthetic-customer-token");
  assert.equal(h["x-publishable-api-key"], "pk_synthetic");
});
test("generated API errors preserve structured recovery data", async (t) => {
  const data = {
    message: "synthetic transfer conflict",
    source_cart: { id: "source", purchase_state: "open" },
  };
  const f = await generatedRequestFixture(t, { ok: false, status: 409, data });
  await assert.rejects(f.context.callRequest("/transfer"), (error) => {
    assert.equal(error.status, 409);
    assert.equal(error.data, data);
    return true;
  });
});
test("completed transfer clears only its source pointer and resets the current cart view", async (t) => {
  const f = await generatedRequestFixture(t);
  assert.equal(typeof f.context.panel.onTransferred, "function");
  f.context.panel.onTransferred("A", "source");
  const s = f.state();
  assert.deepEqual(s.cartIds, { B: "other" });
  assert.equal(s.cart, null);
  assert.deepEqual(s.shippingOptions, []);
  assert.equal(s.shippingOptionId, "");
  assert.deepEqual(s.deliveryDraft, {});
  assert.equal(s.saveCount, 1);
});
test("completed old transfer cannot clear a newer cart selected by the buyer", async (t) => {
  const f = await generatedRequestFixture(t);
  f.context.selectNew();
  assert.equal(typeof f.context.panel.onTransferred, "function");
  f.context.panel.onTransferred("A", "source");
  assert.deepEqual(f.state().cartIds, { A: "new", B: "other" });
  assert.equal(f.state().cart.id, "new");
});
test("pending transfer keeps the cart available for status recovery", async (t) => {
  const f = await generatedRequestFixture(t);
  assert.equal(typeof f.context.panel.onTransferPending, "function");
  f.context.panel.onTransferPending();
  assert.deepEqual(f.state().cartIds, { A: "source", B: "other" });
  assert.equal(f.state().cart.id, "source");
  assert.match(f.state().notice, /Transfert en cours/);
});
