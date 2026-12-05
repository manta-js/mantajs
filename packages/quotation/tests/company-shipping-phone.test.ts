import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

// Execute the actual drawer and its handlers with native SDK calls captured.
// This host models keyed component state, not browser focus or DOM behavior.
function mount(initialPhone = "+33123456789", loaded = true) {
  let draftId = "draft_a";
  let companyId = "company_a";
  let observedPhone = initialPhone;
  let available = loaded;
  let key: unknown;
  let cursor = 0;
  let state: any[] = [];
  const writes: any[] = [];
  const navigation: string[] = [];
  let invalidations = 0;
  let failure: Error | undefined;
  const addresses = [
    { id: "addr_company_a", address_1: "Company address A" },
    { id: "addr_company_b", address_1: "Company address B" },
  ];
  const jsx = (type: any, props: any, key?: string) => ({ type, props, key });
  const exports: any = {};
  const ui: Record<string, any> = Object.fromEntries(
    ["Button", "Input", "Label", "Skeleton", "Text"].map((name) => [
      name,
      name,
    ]),
  );
  for (const name of ["Drawer", "Select"])
    ui[name] = Object.fromEntries(
      [
        "Content",
        "Header",
        "Title",
        "Body",
        "Footer",
        "Trigger",
        "Value",
        "Item",
      ].map((part) => [part, `${name}.${part}`]),
    );
  const sandbox = vm.createContext({
    exports,
    require(name: string) {
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "react")
        return {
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
        };
      if (name === "@medusajs/ui") return ui;
      if (name === "react-router-dom")
        return {
          useParams: () => ({
            negotiation_id: `proposal_${draftId}`,
            id: draftId,
          }),
          useNavigate: () => (path: string) => navigation.push(path),
          useLocation: () => ({
            pathname: `/b2b/quote-requests/proposal_${draftId}/draft/${draftId}/shipping-address`,
          }),
        };
      if (name === "@tanstack/react-query")
        return {
          useQueryClient: () => ({
            invalidateQueries: async () => {
              invalidations++;
            },
          }),
        };
      if (name === "../lib/api")
        return {
          useResource: (path: string) =>
            path.endsWith("/addresses")
              ? { data: { addresses }, loading: false }
              : {
                  data: available
                    ? {
                        proposition: {
                          company_id: companyId,
                          draft_order: {
                            shipping_address: {
                              id: "native_address_never_submit",
                              phone: observedPhone,
                            },
                          },
                        },
                      }
                    : null,
                  loading: !available,
                },
        };
      if (name === "./runtime")
        return {
          useCommerceSpace: () => ({
            sdk: {
              client: {
                fetch: async (path: string, init: any) => {
                  writes.push({
                    path,
                    method: init.method,
                    body: JSON.parse(JSON.stringify(init.body)),
                  });
                  if (failure) throw failure;
                  return { draft_order: { id: draftId } };
                },
              },
            },
          }),
        };
      throw new Error(`Unexpected dependency ${name}`);
    },
  });
  const file = new URL(
    "../src/admin/shared/commerce/company-shipping-address.tsx",
    import.meta.url,
  );
  vm.runInContext(
    ts.transpileModule(readFileSync(file, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText,
    sandbox,
  );
  function render() {
    const drawer = exports.CompanyShippingAddress();
    if (key !== drawer.key) {
      key = drawer.key;
      state = [];
    }
    cursor = 0;
    return drawer.type(drawer.props);
  }
  function nodes(node?: any): any[] {
    if (!arguments.length) node = render();
    if (!node || typeof node !== "object") return [];
    return [
      node,
      ...Object.values(node.props || {})
        .flatMap((value: any) => (Array.isArray(value) ? value : [value]))
        .flatMap((value) => nodes(value)),
    ];
  }
  return {
    writes,
    navigation,
    get invalidations() {
      return invalidations;
    },
    phone() {
      return nodes().find(
        (node) => node.type === "Input" && node.props.type === "tel",
      );
    },
    save() {
      return nodes().find(
        (node) => node.type === "Button" && node.props.children === "Save",
      );
    },
    changePhone(value: string) {
      const field = this.phone();
      assert.ok(field, "Phone override field is available");
      field.props.onChange({ target: { value } });
    },
    select(value: string) {
      nodes()
        .find((node) => node.type === ui.Select)!
        .props.onValueChange(value);
    },
    async submit() {
      await nodes()
        .find((node) => node.type === "form")!
        .props.onSubmit({ preventDefault() {} });
    },
    observe(phone: string, nextDraft = draftId) {
      observedPhone = phone;
      draftId = nextDraft;
      available = true;
    },
    fail(error: Error) {
      failure = error;
    },
  };
}

test("loaded draft phone is prefilled as a labelled tel field, while an untouched drawer cannot save", () => {
  const ui = mount();
  const field = ui.phone();
  assert.ok(field, "Phone override field is available");
  assert.equal(field.props.value, "+33123456789");
  assert.equal(field.props.maxLength, 100);
  assert.equal(ui.save().props.disabled, true);
});
test("a changed phone alone sends the trimmed override through the native SDK and keeps the address", async () => {
  const ui = mount();
  ui.changePhone("  +33987654321  ");
  assert.equal(ui.save().props.disabled, false);
  await ui.submit();
  assert.deepEqual(ui.writes, [
    {
      path: "/admin/draft-orders/draft_a",
      method: "POST",
      body: { shipping_phone: "+33987654321" },
    },
  ]);
  assert.equal(ui.invalidations, 1);
  assert.deepEqual(ui.navigation, [".."]);
});
test("a registered address can change alone without resending the untouched draft phone", async () => {
  const ui = mount();
  ui.select("addr_company_b");
  assert.equal(ui.save().props.disabled, false);
  await ui.submit();
  assert.deepEqual(ui.writes[0].body, {
    shipping_address_id: "addr_company_b",
  });
  assert.ok(!JSON.stringify(ui.writes).includes("native_address_never_submit"));
});
test("address plus phone sends only a trusted Company id and the explicit phone override", async () => {
  const ui = mount();
  ui.select("addr_company_a");
  ui.changePhone(" +33111111111 ");
  await ui.submit();
  assert.deepEqual(ui.writes[0].body, {
    shipping_address_id: "addr_company_a",
    shipping_phone: "+33111111111",
  });
});
test("empty or unchanged phones never become a phone-clearing request", async () => {
  const ui = mount();
  ui.changePhone("   ");
  assert.equal(ui.save().props.disabled, true);
  await ui.submit();
  assert.equal(ui.writes.length, 0);
  ui.select("addr_company_b");
  await ui.submit();
  assert.deepEqual(ui.writes[0].body, {
    shipping_address_id: "addr_company_b",
  });
});
test("long phones and address ids absent from the trusted list are refused before SDK writes", async () => {
  const ui = mount();
  ui.changePhone("x".repeat(101));
  await ui.submit();
  assert.deepEqual(ui.writes, []);
  ui.changePhone("+33123456789");
  ui.select("native_address_never_submit");
  await ui.submit();
  assert.deepEqual(ui.writes, []);
});
test("late loading initializes once, refresh keeps local edits and another draft in the same Company starts fresh", () => {
  const ui = mount("", false);
  assert.equal(ui.save().props.disabled, true);
  ui.observe("+33123456789");
  assert.equal(ui.phone()?.props.value, "+33123456789");
  ui.changePhone("+33987654321");
  ui.observe("+33222222222");
  assert.equal(ui.phone()?.props.value, "+33987654321");
  ui.observe("+33333333333", "draft_b");
  assert.equal(ui.phone()?.props.value, "+33333333333");
  assert.equal(ui.save().props.disabled, true);
});
test("native SDK failure keeps the edit on screen without successful cache/navigation effects", async () => {
  const ui = mount();
  ui.changePhone("+33987654321");
  ui.fail(new Error("Revision changed"));
  await ui.submit();
  assert.equal(ui.phone()?.props.value, "+33987654321");
  assert.equal(ui.invalidations, 0);
  assert.deepEqual(ui.navigation, []);
});
