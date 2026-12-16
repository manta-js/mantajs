import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { resolve } from "node:path";
import ts from "typescript";

function mount(file: string, initial: any = {}) {
  const state: any[] = []; let cursor = 0;
  const calls: any[] = []; let closed = 0, refreshed = 0, prompts = 0;
  const control = { allowed: true, confirmed: true, failure: false, data: initial };
  const jsx = (type: any, props: any) => ({ type, props });
  const ui = new Proxy({}, { get: (_, name) => name === "toast" ? { success() {}, error() {} } : name === "usePrompt" ? () => async () => { prompts++; return control.confirmed; } : String(name) });
  const exports: any = {};
  vm.runInNewContext(ts.transpileModule(readFileSync(resolve(__dirname, file), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText, {
    exports, Error,
    require(name: string) {
      if (name === "react") return { useId: () => "role", useState(value: any) { const i = cursor++; if (!(i in state)) state[i] = value; return [state[i], (next: any) => { state[i] = typeof next === "function" ? next(state[i]) : next; }]; } };
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "@medusajs/ui") return ui;
      if (name === "@medusajs/icons" || name === "@medusajs/dashboard/components") return new Proxy({}, { get: (_, key) => String(key) });
      if (name === "@medusajs/dashboard/hooks") return { PermissionGuard: "PermissionGuard", usePermissions: () => ({ hasPermission: () => control.allowed }) };
      if (name === "react-router-dom") return { Link: "Link", useParams: () => ({ id: "request_a" }) };
      if (name.endsWith("i18n/core-labels")) return { coreLabel: (value: string) => value, useCoreLocale() {} };
      if (name.endsWith("components/table")) return { ErrorState: "ErrorState" };
      if (name.endsWith("components/admission-company-picker")) return { AdmissionCompanyPicker: "AdmissionCompanyPicker" };
      if (name.endsWith("lib/api")) return {
        date: (value: string) => value,
        useResource: () => ({ data: control.data, loading: false, refresh() { refreshed++; } }),
        api: async (...args: any[]) => { calls.push(args); if (control.failure) throw new Error("Native conflict"); return {}; },
      };
      throw new Error(`Unexpected dependency ${name}`);
    },
  });
  const nodes = (tree: any): any[] => !tree || typeof tree !== "object" ? [] : [tree, ...Object.values(tree.props || {}).flatMap((value: any) => (Array.isArray(value) ? value : [value]).flatMap(nodes))];
  return { exports, control, calls, counts: () => ({ closed, refreshed, prompts }), nodes,
    role(props: any) { cursor = 0; return exports.CompanyBuyerRoleEditor({ companyId: "company/a", customerId: "customer/b", role: "admin", editable: control.allowed, onClose: () => closed++, onRefresh: () => refreshed++, ...props }); },
    admission() { cursor = 0; return exports.default().props.children.type(); },
  };
}

test("membership role is text and its drawer preserves the native role write", async () => {
  const host = mount("../src/admin/components/company-role-select.tsx");
  const cell = host.exports.CompanyBuyerRoleCell({ role: "member" });
  assert.equal(cell.props.children, "Member");
  const chooser = host.nodes(host.role({})).find(n => typeof n.type === "function" && n.type.name === "CompanyRoleSelect");
  chooser.props.onChange("member");
  await host.nodes(host.role({})).find(n => n.type === "form").props.onSubmit({ preventDefault() {} });
  assert.deepEqual(JSON.parse(JSON.stringify(host.calls[0])), ["/admin/b2b/companies/company%2Fa/buyers/customer%2Fb/role", "POST", { role: "member" }]);
  assert.equal(host.counts().closed, 1); assert.equal(host.counts().refreshed, 1);
  host.control.allowed = false; assert.equal(host.role({}), null);
});

test("role conflicts keep the drawer and do not report a saved membership", async () => {
  const host = mount("../src/admin/components/company-role-select.tsx");
  host.control.failure = true;
  host.nodes(host.role({})).find(n => typeof n.type === "function" && n.type.name === "CompanyRoleSelect").props.onChange("member");
  await host.nodes(host.role({})).find(n => n.type === "form").props.onSubmit({ preventDefault() {} });
  assert.equal(host.counts().closed, 0); assert.equal(host.counts().refreshed, 0);
  assert.ok(host.nodes(host.role({})).some(n => n.props?.role === "alert" && n.props.children === "Native conflict"));
});

test("Company invitation sends email alone, keeping accessible errors", () => {
  const page = readFileSync(resolve(__dirname, "../src/admin/routes/b2b/invitations/components/invite-form.tsx"), "utf8");
  assert.doesNotMatch(page, /CompanyRole|setRole/);
  assert.ok(page.includes('"POST", { email: email.trim() }'));
  assert.ok(page.includes('role="alert"'));
});

const request = () => ({ admission_request: { id: "request_a", status: "pending", payload: { legal_name: "Native QA", contact: { email: "qa@example.test" }, billing_address: {}, country_code: "fr", currency_code: "eur" } } });
test("access review keeps permission, pending status and native confirmation guards", async () => {
  const host = mount("../src/admin/routes/b2b/admission-requests/[id]/page.tsx", request());
  const menu = () => host.nodes(host.admission()).find(n => n.type === "ActionMenu");
  menu().props.groups[0].actions.find((a: any) => a.label === "Approve and grant access").onClick();
  const submit = () => host.nodes(host.admission()).find(n => n.type === "form");
  host.control.confirmed = false;
  await submit().props.onSubmit({ preventDefault() {} });
  assert.equal(host.calls.length, 0); assert.equal(host.counts().prompts, 1);
  host.control.confirmed = true;
  await submit().props.onSubmit({ preventDefault() {} });
  assert.deepEqual(JSON.parse(JSON.stringify(host.calls[0])), ["/admin/b2b/admission-requests/request_a/approve", "POST", {}]);
  assert.equal(host.nodes(host.admission()).find(n => n.type === "Drawer").props.open, false);
  host.control.data.admission_request.status = "approved";
  assert.equal(menu(), undefined);
  host.control.data.admission_request.status = "pending"; host.control.allowed = false;
  assert.equal(menu(), undefined);
});

test("rejection moves only the existing reason field into the native drawer", async () => {
  const host = mount("../src/admin/routes/b2b/admission-requests/[id]/page.tsx", request());
  host.nodes(host.admission()).find(n => n.type === "ActionMenu").props.groups[0].actions.find((a: any) => a.label === "Reject request").onClick();
  let nodes = host.nodes(host.admission());
  assert.ok(!nodes.some(n => n.type === "AdmissionCompanyPicker"));
  nodes.find(n => n.type === "Textarea").props.onChange({ target: { value: "  Wrong legal identity  " } });
  nodes = host.nodes(host.admission());
  await nodes.find(n => n.type === "form").props.onSubmit({ preventDefault() {} });
  assert.deepEqual(JSON.parse(JSON.stringify(host.calls[0])), ["/admin/b2b/admission-requests/request_a/reject", "POST", { reason: "Wrong legal identity" }]);
});
