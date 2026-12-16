import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as actualApi from "../src/admin/shared/lib/api";
import locales from "../src/admin/i18n";

// Exercise the real component's event handlers and HTTP helper. A small hook
// host supplies server observations; integrated browser coverage remains E2E.
function mount(initial: Record<string, any>, kind = "quote-requests", permissions = ["*"]) {
  let p = initial;
  const opened: string[] = [];
  const state: any[] = [];
  let cursor = 0;
  const file = new URL(
    "../src/admin/shared/components/negotiation-detail.tsx",
    import.meta.url,
  );
  const nativeRequire = createRequire(file);
  const jsx = (type: any, props: any, key?: string) => ({ type, props, key });
  const components = new Proxy(
    {},
    {
      get: (_, name) =>
        name === "usePrompt" ? () => async () => true : String(name),
    },
  );
  const react = {
    useEffect() {},
    useState(value: any) {
      const slot = cursor++;
      if (!(slot in state))
        state[slot] = typeof value === "function" ? value() : value;
      return [
        state[slot],
        (value: any) => {
          state[slot] =
            typeof value === "function" ? value(state[slot]) : value;
        },
      ];
    },
    useRef(value: any) {
      const slot = cursor++;
      return (state[slot] ||= { current: value });
    },
  };
  const exports: any = {};
  const context = vm.createContext({
    exports,
    console,
    Date,
    window: { open: (path: string) => opened.push(path) },
    setTimeout,
    require(name: string) {
      if (name === "@medusajs/dashboard/hooks")
        return { PermissionGuard: "PermissionGuard", useDate: () => ({ getFullDate: ({date}: {date: string}) => date }), usePermissions: () => ({ hasPermission: (permission: string) => permissions.includes("*") || permissions.includes(permission) }) };
      if (name === "react-i18next") return { useTranslation: () => ({ t: (key: string, fallback?: string) => {
        const value = key.split(".").reduce((row: any, part) => row?.[part], locales.en.translation);
        return typeof value === "string" ? value : fallback || key;
      } }) };
      if (name === "react") return react;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "@medusajs/ui") return components;
      if (name === "@medusajs/dashboard/components" || name === "@medusajs/icons") return new Proxy({}, { get: (_, property) => String(property) });
      if (name === "react-router-dom")
        return {
          Link: "Link",
          Outlet: "Outlet",
          useParams: () => ({ negotiation_id: p.id }),
          useHref: (to: string) => `/app${to}`,
        };
      if (name === "@mantajs/core/admin-sales")
        return { representativeName: () => "Owner" };
      if (name === "../lib/api")
        return {
          ...actualApi,
          useResource: () => ({
            data: { proposition: p, delivery: { email_enabled: true } },
            refresh() {},
          }),
        };
      if (name.startsWith("./"))
        return new Proxy({}, { get: (_, prop) => String(prop) });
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
    context,
  );
  function render() {
    cursor = 0;
    return exports.NegotiationDetail({ kind });
  }
  function nodes(tree?: any): any[] {
    if (!arguments.length) tree = render();
    if (!tree || typeof tree !== "object") return [];
    const children = Object.values(tree.props || {}).flatMap((v: any) =>
      Array.isArray(v) ? v : [v],
    );
    return [tree, ...children.flatMap((v: any) => nodes(v))];
  }
  const text = (node: any): string =>
    typeof node === "string"
      ? node
      : Array.isArray(node)
        ? node.map(text).join("")
        : node?.props
          ? text(node.props.children)
          : "";
  return {
    render,
    opened,
    openPublication() { nodes().filter(n => n.type === "ActionMenu").flatMap(n => n.props.groups).flatMap(group => group.actions).find(a => a.label === "Make available").onClick(); },
    async publish() { this.openPublication(); await nodes().find(n => n.type === "form").props.onSubmit({ preventDefault() {} }); },
    nodes,
    text,
    observe(next: any) {
      p = next;
    },
    button(name: string) {
      const rendered = nodes();
      const button = rendered.find((n) => n.type === "Button" && text(n) === name && typeof n.props.onClick === "function");
      if (button) return button;
      // Native ActionMenu stores its real guarded actions in groups; expose the
      // same handlers, disabled flags and navigation targets to these tests.
      const action = rendered.filter(n => n.type === "ActionMenu")
        .flatMap(n => n.props.groups).flatMap(group => group.actions)
        .find(action => action.label === name);
      return action ? { type: "MenuItem", props: action } : undefined;
    },
    expiry() {
      return nodes().find((n) => ["publication-expiry", "proposal-expiry"].includes(n.props?.id));
    },
  };
}
const proposal = (status = "draft", patch = {}) => ({
  id: "proposal_a",
  company_id: "company_a",
  revision: 3,
  status,
  expires_at: "2099-12-10T12:34:56.789Z",
  history: [],
  ...patch,
});
function capture(t: any) {
  const calls: { path: string; body: any; headers: Headers }[] = [];
  t.mock.method(globalThis, "fetch", async (path: any, init: RequestInit) => {
    calls.push({
      path: String(path),
      body: JSON.parse(String(init.body)),
      headers: new Headers(init.headers),
    });
    return new Response("{}", {
      headers: { "content-type": "application/json" },
    });
  });
  return calls;
}
test("untouched publication preserves exact expiry seconds and milliseconds", async (t) => {
  const calls = capture(t);
  const ui = mount(proposal());
  ui.openPublication();
  assert.ok(ui.expiry().props.value, "Existing expiry is visible");
  await ui.publish();
  assert.equal(calls[0].body.expires_at, "2099-12-10T12:34:56.789Z");
});
test("clearing expiry is explicit and scoped to the observed dossier/revision", async (t) => {
  const calls = capture(t);
  const ui = mount(proposal());
  ui.openPublication();
  ui.expiry().props.onChange(null);
  await ui.publish();
  assert.equal(calls[0].body.expires_at, null);
  ui.observe(
    proposal("draft", { revision: 4, expires_at: "2099-12-11T00:00:00.123Z" }),
  );
  await ui.publish();
  assert.equal(calls[1].body.expires_at, "2099-12-11T00:00:00.123Z");
  ui.observe(
    proposal("draft", {
      id: "proposal_b",
      expires_at: "2099-12-12T00:00:00.456Z",
    }),
  );
  await ui.publish();
  assert.equal(calls[2].body.expires_at, "2099-12-12T00:00:00.456Z");
});
test("email retry after an ambiguous response reuses its key, including remount", async (t) => {
  const calls: Headers[] = [];
  let fail = true;
  t.mock.method(globalThis, "fetch", async (_path: any, init: RequestInit) => {
    calls.push(new Headers(init.headers));
    if (fail) throw new TypeError("Connection lost after request");
    return new Response("{}", {
      headers: { "content-type": "application/json" },
    });
  });
  await mount(proposal("published"))
    .button("Request email delivery")
    .props.onClick();
  const key = calls[0].get("idempotency-key");
  assert.match(key || "", /^[\x21-\x7e]{16,128}$/);
  fail = false;
  await mount(proposal("published"))
    .button("Request email delivery")
    .props.onClick();
  assert.equal(calls[1].get("idempotency-key"), key);
  await mount(proposal("published"))
    .button("Request email delivery")
    .props.onClick();
  assert.notEqual(
    calls[2].get("idempotency-key"),
    key,
    "A confirmed request ends the ambiguous attempt",
  );
});
test("email identities differ between revisions and dossiers", async (t) => {
  const calls = capture(t);
  for (const patch of [{}, { revision: 4 }, { id: "proposal_b" }])
    await mount(proposal("published", patch))
      .button("Request email delivery")
      .props.onClick();
  assert.equal(
    new Set(calls.map((c) => c.headers.get("idempotency-key"))).size,
    3,
  );
});
test("RFQ cancellation closes private, requested, shared and expired requests through its dedicated route", async (t) => {
  const calls = capture(t);
  for (const p of [
    proposal(),
    proposal("requested"),
    proposal("published"),
    proposal("changes_requested"),
    proposal("published", { expires_at: "2000-01-01T00:00:00Z" }),
  ]) {
    const button = mount(p).button("Cancel request");
    assert.ok(button && !button.props.disabled);
    await button.props.onClick();
  }
  assert.equal(calls.length, 5);
  for (const call of calls) {
    assert.match(call.path, /\/propositions\/proposal_a\/cancel$/);
    assert.equal(call.body.revision, 3);
  }
  for (const status of ["confirmed", "cancelled"])
    assert.equal(mount(proposal(status)).button("Cancel request"), undefined);
  const closed = mount(proposal("cancelled"));
  assert.equal(closed.button("Make available"), undefined);
  assert.equal(closed.button("Edit offer"), undefined);
});
test("backend-permitted rejected revisions remain editable and confirmed messages remain writable", () => {
  for (const status of ["customer_rejected", "merchant_rejected"]) {
    const ui = mount(proposal(status));
    assert.ok(ui.button("Edit offer")?.props.to.includes("/draft/"));
  }
  const ui = mount(proposal("confirmed"));
  const messages = ui.nodes().find((n) => n.props?.path?.endsWith("/messages"));
  assert.equal(messages?.props.readOnly, false);
});
test("existing print route remains available during a private revision", () => {
  const revision = mount(
    proposal("draft", { history: [{ action: "published" }] }),
  );
  revision.button("Print / save PDF").props.onClick();
  assert.equal(revision.opened[0], "/app/b2b/quote-requests/proposal_a/print");
});

test("merchant can read the customer's requested changes before editing either offer facade", () => {
  const message =
    "Please adjust quantity\nKeep <strong>this text</strong> literal";
  for (const kind of ["quote-requests", "sales-proposals"]) {
    const ui = mount(
      proposal("changes_requested", { change_request: message }),
      kind,
    );
    assert.ok(
      ui.nodes().some(node => node.type === "Text" && ui.text(node).includes(message)),
      "Customer feedback must be visible before opening the native editor",
    );
    assert.ok(
      ui
        .nodes()
        .some((node) => node.props?.title === "Customer requested changes"),
    );
    const feedback = ui
      .nodes()
      .find((node) => node.type === "Text" && node.props.children === message);
    assert.ok(feedback, "Feedback is a plain React text child");
    assert.equal(feedback.props.dangerouslySetInnerHTML, undefined);
  }
});


test("sales proposal document uses the native draft host and keeps proposal exchanges in its slots", () => {
  const ui = mount(proposal("published", { draft_order_id: "order_native", company: { name: "Rivage" } }), "sales-proposals");
  const document = ui.nodes().find((node) => node.type === "ProposalDocument");
  assert.ok(document, "The linked native draft renders the proposal document");
  assert.equal(document.props.draftId, "order_native");
  assert.equal(document.props.negotiationId, "proposal_a");
  assert.equal(document.props.base, "/b2b/sales-proposals/proposal_a");
  assert.ok(document.props.heading);
  assert.ok(document.props.mainAfter);
  assert.ok(document.props.sidebarAfter);
  assert.ok(!ui.nodes().some((node) => node.type === "CommercialSnapshot"));
  assert.ok(ui.nodes().some((node) => node.props?.path?.endsWith("/messages")));
  assert.ok(ui.nodes().some((node) => node.props?.path?.endsWith("/notes")));
  assert.ok(ui.button("Withdraw"));
});

test("quotation uses its own native draft runtime and preserves request actions", () => {
  const ui = mount(proposal("published", { draft_order_id: "quote_draft" }), "quote-requests");
  assert.ok(!ui.nodes().some((node) => node.type === "CommercialSnapshot"));
  const document = ui.nodes().find((node) => node.type === "ProposalDocument");
  assert.ok(document);
  assert.equal(document.props.base, "/b2b/quote-requests/proposal_a");
  assert.equal(document.props.draftId, "quote_draft");
  assert.ok(ui.button("Cancel request"));
  assert.equal(ui.button("Withdraw"), undefined);
  assert.equal(ui.button("Convert to order"), undefined);
});

test("merchant conversion sends the observed draft version through the proposal engine", async (t) => {
  const calls = capture(t);
  const ui = mount(proposal("published", { draft_order_id: "order_native", draft_order: { version: 7 } }), "sales-proposals");
  const button = ui.button("Convert to order");
  assert.ok(button && !button.props.disabled);
  await button.props.onClick();
  assert.equal(calls[0].path, "/admin/b2b/sales-proposals/proposal_a/convert-to-order");
  assert.deepEqual(calls[0].body, { revision: 3, draft_version: 7 });
});

test("merchant conversion is absent for private, closed, unversioned or editing proposals and quotations", () => {
  for (const [status, patch] of [
    ["draft", { draft_order: { version: 7 } }],
    ["confirmed", { draft_order: { version: 7 } }],
    ["published", {}],
    ["published", { draft_order: { version: 7 }, revision_in_progress: true }],
  ] as const) {
    assert.equal(mount(proposal(status, patch), "sales-proposals").button("Convert to order"), undefined);
  }
  assert.equal(mount(proposal("published", { draft_order: { version: 7 } }), "quote-requests").button("Convert to order"), undefined);
});


test("read-only merchants cannot convert a published proposal", () => {
  const ui = mount(proposal("published", { draft_order: { version: 7 } }), "sales-proposals", ["order:read"]);
  assert.equal(ui.button("Convert to order"), undefined);
  assert.equal(ui.button("Withdraw"), undefined);
});


test("proposal publication drawer closes on successful publish and preserves errors", async (t) => {
  const ui = mount(proposal(), "sales-proposals");
  ui.button("Make available").props.onClick();
  const drawer = () => ui.nodes().find(n => n.type === "Drawer");
  assert.equal(drawer().props.open, true);
  let fail = true;
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(fail ? { message: "Observed revision changed" } : {}), { status: fail ? 409 : 200, headers: { "content-type": "application/json" } }));
  const submit = () => ui.nodes().find(n => n.type === "form" && n.props.onSubmit);
  await submit().props.onSubmit({ preventDefault() {} });
  assert.equal(drawer().props.open, true, "Conflict keeps expiry edits visible");
  assert.ok(ui.nodes().some(n => n.props?.role === "alert" && ui.text(n) === "Observed revision changed"));
  fail = false;
  await submit().props.onSubmit({ preventDefault() {} });
  assert.equal(drawer().props.open, false, "Successful native publication closes the drawer");
});

test("requested quotation keeps Prepare offer and company-scoped native editor navigation", () => {
  const ui = mount(proposal("requested", { draft_order_id: "quote_draft" }), "quote-requests");
  assert.equal(ui.button("Prepare offer").props.to, "/b2b/quote-requests/proposal_a/draft/quote_draft/items");
  assert.ok(ui.button("Cancel request"));
});
