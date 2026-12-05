import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";
const original = readFileSync(
  new URL(
    "../packages/core/src/admin/commerce/draft-source.mjs",
    import.meta.url,
  ),
  "utf8",
);
const adapterFile = new URL(
  "../scripts/native-draft-items-save.mjs",
  import.meta.url,
);
const adapter =
  !process.env.OPEN_LINE_BASELINE && existsSync(adapterFile)
    ? await import(adapterFile.href)
    : null;
function fixture({
  valid = true,
  fail = false,
  keyboard = false,
  modal = false,
  generatedSource,
  commitLine,
  requestError = false,
  confirmError = false,
} = {}) {
  const source =
    generatedSource ??
    (adapter
      ? adapter.adaptNativeDraftItemsSave(original, "test:editors")
      : original);
  const name = source.includes("var NativeItemsForm =")
    ? "NativeItemsForm"
    : "ItemsForm";
  const start = source.indexOf(`var ${name} =`),
    end = source.slice(start).search(/var Item\d* =/) + start;
  let code = source.slice(start, end);
  assert.ok(end > start, "native ItemsForm boundary exists");
  const events = [];
  let closed = false;
  let keydown;
  const jsx = (type, props) => ({ type, props });
  const values = {
    jsx,
    jsxs: jsx,
    Object,
    Promise,
    useState: (value) => [
      value === null && modal ? "items-modal" : value,
      () => {},
    ],
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useEffect: (fn) => {
      fn();
    },
    useDebouncedSearch: () => ({
      searchValue: "",
      query: "",
      onSearchValueChange() {},
    }),
    usePermissions: () => ({ hasPermission: () => false }),
    matchSorter: (values) => values,
    getStylizedAmount: () => "EUR",
    useRouteModal: () => ({
      handleSuccess: () => {
        closed = true;
        events.push("close");
      },
    }),
    useDraftOrderRequestEdit: () => ({
      mutateAsync: async (_, callbacks) => {
        events.push("request");
        if (requestError) {
          const error = Error("Native request failure");
          callbacks.onError(error);
          throw error;
        }
        callbacks.onSuccess();
      },
    }),
    useDraftOrderConfirmEdit: () => ({
      mutateAsync: async (_, callbacks) => {
        events.push("confirm");
        if (confirmError) {
          const error = Error("Native confirm failure");
          callbacks.onError(error);
          throw error;
        }
        callbacks.onSuccess();
        callbacks.onSettled();
      },
    }),
    useBoundDraftItemEditors: (id) => ({
      save: async (target, finalize) => {
        assert.equal(id, "draft_a");
        assert.equal(target, id);
        events.push("validate");
        if (!valid) throw Error("Invalid item");
        events.push("commit-line");
        if (fail) throw Error("Native line failure");
        await commitLine?.();
        await finalize();
      },
    }),
    toast: { error: (message) => events.push(`error:${message}`) },
    document: {
      addEventListener: (_, fn) => {
        keydown = fn;
      },
      removeEventListener() {},
    },
  };
  // esbuild disambiguates imported bindings in the larger Core bundle.
  code = code.replace(/\b([A-Za-z_$][\w$]*?)(\d+)\b/g, (symbol, base) =>
    Object.hasOwn(values, base) ? base : symbol,
  );
  for (const [symbol] of code.matchAll(/\b[A-Z][\w$]*\b/g)) {
    if (!(symbol in values))
      values[symbol] = new Proxy(function () {}, {
        get: (_, property) => `${symbol}.${String(property)}`,
      });
  }
  const context = vm.createContext(values);
  vm.runInContext(code, context);
  const tree = context[name]({
    preview: {
      id: "draft_a",
      items: [{ id: "line_a", quantity: 2, unit_price: 80 }],
    },
    currencyCode: "eur",
  });
  function visit(value) {
    if (!value || typeof value !== "object") return [];
    return [
      value,
      ...Object.values(value.props || {})
        .flatMap((child) => (Array.isArray(child) ? child : [child]))
        .flatMap(visit),
    ];
  }
  const button = visit(tree).find((node) => node.props?.children === "Save");
  return {
    events,
    get closed() {
      return closed;
    },
    async save() {
      if (keyboard) {
        let prevented = false;
        keydown({
          key: "Enter",
          ctrlKey: true,
          preventDefault() {
            prevented = true;
          },
          stopPropagation() {},
        });
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(prevented, !modal);
      } else await button.props.onClick();
    },
  };
}
test("global native Save commits an open row before request, confirm and close", async () => {
  const f = fixture();
  await f.save();
  assert.deepEqual(f.events, [
    "validate",
    "commit-line",
    "request",
    "confirm",
    "close",
  ]);
});
test("invalid open row prevents native request and confirmation and leaves the drawer open", async () => {
  const f = fixture({ valid: false });
  await f.save();
  assert.equal(f.closed, false);
  assert.deepEqual(f.events, ["validate", "error:Invalid item"]);
});
test("a native row write error prevents finalization", async () => {
  const f = fixture({ fail: true });
  await f.save();
  assert.equal(f.closed, false);
  assert.deepEqual(f.events, [
    "validate",
    "commit-line",
    "error:Native line failure",
  ]);
});
for (const phase of ["request", "confirm"]) {
  test(`native ${phase} onError callback and rejected promise produce one global toast`, async () => {
    const f = fixture({ [phase + "Error"]: true });
    await f.save();
    assert.equal(f.closed, false);
    assert.deepEqual(f.events.filter((event) => event.startsWith("error:")), [`error:Native ${phase} failure`]);
  });
}
test("Ctrl Enter follows global Save and prevents the nested form default", async () => {
  const f = fixture({ keyboard: true });
  await f.save();
  assert.deepEqual(f.events, [
    "validate",
    "commit-line",
    "request",
    "confirm",
    "close",
  ]);
});

test("global shortcut leaves a stacked item dialog's own keyboard handling intact", async () => {
  const f = fixture({ keyboard: true, modal: true });
  await f.save();
  assert.deepEqual(f.events, []);
});
if (adapter) {
  test("the adapter rejects unreviewed upstream item forms and versions", () => {
    assert.throws(
      () =>
        adapter.adaptNativeDraftItemsSave(
          original.replace("quantity: item.quantity,", "quantity: 123,"),
          "test:editors",
        ),
      /review global item saving/,
    );
    assert.throws(
      () =>
        adapter.adaptNativeDraftItemsSave(
          original.replace(
            "@medusajs/draft-order 2.23.1",
            "@medusajs/draft-order 2.24.0",
          ),
          "test:editors",
        ),
      /version changed/,
    );
  });
  for (const [component, endToken] of [
    ["VariantItem", "var variantItemSchema ="],
    ["CustomItem", "var StackedModalTrigger$1 ="],
  ]) {
    test(`${component}: global row registration retains native values and locks controls without disabling RHF fields`, async () => {
      const source = adapter.adaptNativeDraftItemsSave(
        original,
        "test:editors",
      );
      const start = source.indexOf(`var ${component} =`),
        end = source.indexOf(endToken, start);
      const code = source.slice(start, end);
      const values = { quantity: 7, unit_price: "43", title: "Custom edited" },
        writes = [];
      let nativeError = false,
        globalSaving = true,
        registered,
        closed = false;
      const errors = [];
      const jsx = (type, props) => ({ type, props });
      const form = {
        control: {},
        reset() {},
        trigger: async () => true,
        handleSubmit: (fn) => async () => fn(values),
      };
      const sandboxValues = {
        jsx,
        jsxs: jsx,
        Object,
        useState: () => [
          true,
          (value) => {
            closed = !value;
          },
        ],
        useMemo: (fn) => fn(),
        useEffect: (fn) => fn(),
        useForm: () => form,
        zodResolver: () => {},
        variantItemSchema: {},
        customItemSchema: {},
        convertNumber: Number,
        useDraftItemEditor: (draft, line, editing, registeredForm, submit) => {
          registered = { draft, line, editing, form: registeredForm, submit };
          return true;
        },
        useBoundDraftItemEditors: () => ({ get saving() { return globalSaving; } }),
        toast: { error(message) { errors.push(message); } },
        getLocaleAmount: () => "EUR",
        getNativeSymbol: () => "EUR",
      };
      for (const name of [
        "useDraftOrderUpdateActionItem",
        "useDraftOrderRemoveActionItem",
        "useDraftOrderUpdateItem",
      ])
        sandboxValues[name] = () => ({
          mutateAsync: async (body, callbacks) => {
            if (nativeError) {
              const error = Error("Native line failure");
              callbacks.onError(error);
              throw error;
            }
            writes.push(body);
            callbacks.onSuccess();
          },
          isPending: false,
        });
      for (const [symbol] of code.matchAll(/\b[A-Z][\w$]*\b/g))
        if (!(symbol in sandboxValues))
          sandboxValues[symbol] = new Proxy(function () {}, {
            get: (_, property) => `${symbol}.${String(property)}`,
          });
      const context = vm.createContext(sandboxValues);
      vm.runInContext(code, context);
      const tree = context[component]({
        item: { id: "line_a", quantity: 2, unit_price: 80, title: "Original" },
        preview: { id: "draft_a" },
        currencyCode: "eur",
      });
      const walk = (node) =>
        !node || typeof node !== "object"
          ? []
          : [
              node,
              ...Object.values(node.props || {})
                .flatMap((child) => (Array.isArray(child) ? child : [child]))
                .flatMap(walk),
            ];
      const fieldset = walk(tree).find((node) => node.type === "fieldset");
      assert.equal(fieldset?.props.disabled, true);
      if (component === "CustomItem") {
        const titleField = walk(tree).find(
          (node) => node.props?.name === "title",
        );
        const titleTree = titleField.props.render({
          field: { value: "Original" },
        });
        assert.ok(
          walk(titleTree).some((node) => node.props?.readOnly === true),
          "Existing custom item title cannot be edited by native update APIs",
        );
        assert.ok(
          walk(titleTree).some(
            (node) =>
              node.props?.children === "Replace the item to change its title.",
          ),
          "Explain how to change the title without silently discarding edits",
        );
      }
      assert.equal(registered.draft, "draft_a");
      assert.equal(registered.line, "line_a");
      assert.equal(registered.editing, true);
      await registered.form.handleSubmit(registered.submit)();
      assert.equal(writes.length, 1);
      assert.equal(writes[0].quantity, 7);
      assert.equal(writes[0].unit_price, 43);
      assert.equal(closed, true);
      nativeError = true;
      const global = fixture({ commitLine: () => registered.submit(values) });
      await global.save();
      assert.equal(global.closed, false);
      assert.deepEqual(global.events, ["validate", "commit-line", "error:Native line failure"]);
      assert.deepEqual(errors, [], "The real row onError callback does not duplicate the global catch");
      // globalSubmitting from the rendered bridge is still true here: only the
      // synchronous registry.saving value can preserve the individual toast.
      globalSaving = false;
      await assert.rejects(tree.props.children.props.onSubmit(), /Native line failure/);
      assert.deepEqual(errors, ["Native line failure"]);
    });
  }
}

if (adapter)
  test("row bridge uses native trigger/focus and rejects native handleSubmit invalidity", async () => {
    const file = new URL(
      "../packages/core/src/admin/commerce/draft-item-editor-context.tsx",
      import.meta.url,
    );
    let entry,
      cleanup,
      valid = true;
    const triggers = [],
      committed = [];
    const registry = {
      saving: false,
      subscribe() {
        return () => {};
      },
      register(draft, line, value) {
        assert.equal(draft, "A");
        assert.equal(line, "line");
        entry = value;
        return () => {};
      },
    };
    const form = {
      trigger: async (...args) => {
        triggers.push(args);
        return valid;
      },
      handleSubmit: (submit, invalid) => async () =>
        valid ? submit({ quantity: 7, unit_price: "43" }) : invalid(),
    };
    const exports = {};
    const context = vm.createContext({
      exports,
      requestAnimationFrame: (fn) => fn(),
      require(name) {
        if (name === "react")
          return {
            createContext: () => ({}),
            useContext: () => ({ draftId: "A", registry }),
            useRef: (value) => ({ current: value }),
            useEffect: (fn) => {
              cleanup = fn();
            },
            useSyncExternalStore: (_subscribe, snapshot) => snapshot(),
            useMemo: (fn) => fn(),
            useLayoutEffect() {},
          };
        if (name === "react/jsx-runtime") return { jsx() {} };
        if (name === "./draft-item-editors")
          return { createDraftItemEditors() {} };
        throw Error(name);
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
    assert.equal(
      exports.useDraftItemEditor("A", "line", true, form, async (values) =>
        committed.push(values),
      ),
      false,
    );
    await entry.validate();
    assert.deepEqual(
      triggers.map((args) => JSON.parse(JSON.stringify(args))),
      [[null, { shouldFocus: true }]],
    );
    await entry.commit();
    assert.equal(committed.length, 1);
    assert.equal(committed[0].quantity, 7);
    valid = false;
    await assert.rejects(entry.commit(), /invalid/);
    assert.equal(committed.length, 1);
    assert.throws(
      () => exports.useBoundDraftItemEditors("B"),
      /own draft context/,
    );
    cleanup();
    entry.focusInvalid();
    assert.equal(
      triggers.length,
      1,
      "Unmounted row does not receive delayed focus",
    );
  });

if (!process.env.OPEN_LINE_BASELINE) {
  for (const bundle of [
    "packages/core/src/admin/commerce/screens.js",
    "packages/quotation/src/admin/shared/commerce/screens.js",
    "packages/sales-proposals/src/admin/shared/commerce/screens.js",
  ]) {
    test(`generated ${bundle}: Save and keyboard await row writes; invalid stays open`, async () => {
      const generatedSource = readFileSync(
        new URL(`../${bundle}`, import.meta.url),
        "utf8",
      );
      for (const keyboard of [false, true]) {
        const valid = fixture({ generatedSource, keyboard });
        await valid.save();
        assert.deepEqual(valid.events, [
          "validate",
          "commit-line",
          "request",
          "confirm",
          "close",
        ]);
        const invalid = fixture({ generatedSource, keyboard, valid: false });
        await invalid.save();
        assert.equal(invalid.closed, false);
        assert.deepEqual(invalid.events, ["validate", "error:Invalid item"]);
      }
    });
  }
}
