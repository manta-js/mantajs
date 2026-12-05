import { adaptCoreDraftRuntime } from "../scripts/adapt-core-draft-runtime.mjs";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";
import { test } from "node:test";

const raw = readFileSync(
  new URL(
    "../packages/core/src/admin/commerce/draft-source.mjs",
    import.meta.url,
  ),
  "utf8",
);
const file = new URL("../scripts/native-draft-promotions.mjs", import.meta.url);
const adapter =
  !process.env.PROMOTION_BASELINE && existsSync(file)
    ? await import(file.href)
    : null;
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
function mount({
  requestError = false,
  confirmError = false,
  removal,
  addition,
  generated,
} = {}) {
  const source =
    generated ?? (adapter ? adapter.adaptNativeDraftPromotions(raw) : raw);
  const start = source.indexOf("var PromotionForm ="),
    end = source.indexOf("function getDisplayValue(", start);
  const code = source.slice(start, end);
  const events = [],
    errors = [],
    busy = [],
    cleanup = [];
  let closed = false;
  const jsx = (type, props) => ({ type, props });
  const mutation = (label, action) => () => ({
    isPending: false,
    mutateAsync: async (body, callbacks) => {
      events.push(label);
      try {
        const result = await action?.(body);
        callbacks?.onSuccess?.(result);
        return result;
      } catch (error) {
        callbacks?.onError?.(error);
        throw error;
      } finally {
        callbacks?.onSettled?.();
      }
    },
  });
  const values = {
    jsx,
    jsxs: jsx,
    Object,
    Promise,
    createDraftPromotionQueue: adapter?.createDraftPromotionQueue,
    useState: (initial) => [
      initial,
      (value) => {
        if (typeof value === "boolean") busy.push(value);
      },
    ],
    useMemo: (fn) => fn(),
    useEffect: (fn) => {
      cleanup.push(fn());
    },
    React: {
      useLayoutEffect: (fn) => {
        cleanup.push(fn());
      },
    },
    useCommerceSpace: () => ({
      sdk: { admin: { promotion: { list() {} } } },
      scope: (key) => key,
    }),
    useRouteModal: () => ({
      handleSuccess: () => {
        closed = true;
        events.push("close");
      },
    }),
    getPromotionIds: () => ["promo_a"],
    usePromotions: () => ({
      promotions: [{ id: "promo_a", code: "COMPANY10" }],
      isPending: false,
    }),
    useComboboxData: () => ({ options: [], onSearchValueChange() {} }),
    useDraftOrderAddPromotions: mutation("add", () => addition?.promise),
    useDraftOrderRemovePromotions: mutation("remove", () => removal?.promise),
    useOrderEditRequest: mutation("global-order-edit-request", () => {
      throw Error("Order not found");
    }),
    useDraftOrderRequestEdit: mutation("draft-request", () => {
      if (requestError) throw Error("Request refused");
    }),
    useDraftOrderConfirmEdit: mutation("draft-confirm", () => {
      if (confirmError) throw Error("Confirm refused");
    }),
    toast: { error: (message) => errors.push(message) },
    getDisplayValue: () => "10%",
    clx: () => "",
  };
  for (const [symbol] of code.matchAll(/\b[A-Z][\w$]*\b/g))
    if (!(symbol in values))
      values[symbol] = new Proxy(function () {}, {
        get: (_, property) => `${symbol}.${String(property)}`,
      });
  const context = vm.createContext(values);
  vm.runInContext(code, context);
  const tree = context.PromotionForm({
    preview: { id: "draft_a", items: [], shipping_methods: [] },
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
  const itemProps = walk(tree).find((node) => node.props?.promotion)?.props;
  const item = context.PromotionItem(itemProps);
  return {
    events,
    errors,
    busy,
    get closed() {
      return closed;
    },
    save: tree.props.onSubmit,
    add: walk(tree).find((node) => node.props?.id === "promotion-combobox")
      ?.props.onChange,
    remove: walk(item).find((node) => node.props?.onClick)?.props.onClick,
    dispose: () => cleanup.forEach((fn) => fn?.()),
  };
}
test("native promotion Save requests and confirms a draft, then closes", async () => {
  const ui = mount();
  await ui.save();
  assert.deepEqual(ui.events, ["draft-request", "draft-confirm", "close"]);
  assert.equal(ui.closed, true);
  assert.deepEqual(ui.busy, [true, false]);
});
test("native request rejection remains in the drawer, unlocks Save and reports once", async () => {
  const ui = mount({ requestError: true });
  await ui.save();
  assert.deepEqual(ui.events, ["draft-request"]);
  assert.equal(ui.closed, false);
  assert.equal(ui.busy.at(-1), false);
  assert.deepEqual(ui.errors, ["Request refused"]);
});
if (adapter) {
  test("confirm rejection unlocks Save without closing or unhandled rejection", async () => {
    const ui = mount({ confirmError: true });
    await ui.save();
    assert.deepEqual(ui.events, ["draft-request", "draft-confirm"]);
    assert.equal(ui.closed, false);
    assert.equal(ui.busy.at(-1), false);
    assert.deepEqual(ui.errors, ["Confirm refused"]);
  });
  for (const action of ["add", "remove"]) {
    test(`Save awaits an in-flight native ${action} before request/confirm`, async () => {
      const gate = deferred(),
        ui = mount({ [action === "add" ? "addition" : "removal"]: gate });
      const change = action === "add" ? ui.add("COMPANY10") : ui.remove();
      const save = ui.save();
      await new Promise((resolve) => setImmediate(resolve));
      assert.deepEqual(ui.events, [action]);
      gate.resolve();
      await Promise.all([change, save]);
      assert.deepEqual(ui.events, [
        action,
        "draft-request",
        "draft-confirm",
        "close",
      ]);
    });
    test(`a failed native ${action} prevents an already queued Save; no unhandled rejection`, async () => {
      const gate = deferred(),
        ui = mount({ [action === "add" ? "addition" : "removal"]: gate });
      const change = action === "add" ? ui.add("COMPANY10") : ui.remove();
      const save = ui.save();
      gate.reject(Error("Promotion refused"));
      await Promise.all([change, save]);
      assert.deepEqual(ui.events, [action]);
      assert.equal(ui.closed, false);
      assert.equal(ui.busy.at(-1), false);
      assert.ok(ui.errors.includes("Promotion refused"));
    });
  }
  test("promotion queues isolate drafts, single-flight Save and allow an explicit retry", async () => {
    const a = adapter.createDraftPromotionQueue("a"),
      b = adapter.createDraftPromotionQueue("b"),
      gate = deferred();
    let finalized = 0;
    const first = a.change("a", () => gate.promise);
    const save = a.save("a", async () => {
      finalized++;
    });
    assert.equal(
      a.save("a", async () => {
        finalized++;
      }),
      save,
    );
    await assert.rejects(
      a.change("b", async () => {}),
      /draft/i,
    );
    await assert.rejects(
      a.change("a", async () => {}),
      /save/i,
    );
    await b.save("b", async () => {});
    gate.reject(Error("Native failure"));
    await assert.rejects(first, /Native failure/);
    await assert.rejects(save, /earlier/i);
    assert.equal(finalized, 0);
    await a.save("a", async () => {
      finalized++;
    });
    assert.equal(finalized, 1);
  });
  test("disposing the promotion editor prevents confirmation after an awaited request", async () => {
    const queue = adapter.createDraftPromotionQueue("a"),
      gate = deferred(),
      events = [];
    const save = queue.save("a", async (assertCurrent) => {
      events.push("request");
      await gate.promise;
      assertCurrent();
      events.push("confirm");
    });
    await new Promise((resolve) => setImmediate(resolve));
    queue.dispose();
    gate.resolve();
    await assert.rejects(save, /editor/i);
    assert.deepEqual(events, ["request"]);
  });
  test("native section drift refuses generation", () => {
    assert.throws(
      () =>
        adapter.adaptNativeDraftPromotions(
          raw.replace("var PromotionForm =", "var PromotionFormChanged ="),
        ),
      /changed/i,
    );
  });
  test("the genuine global Order Edit hook is preserved outside the draft form", () => {
    const adapted = adapter.adaptNativeDraftPromotions(raw);
    assert.ok(
      adapted.includes("mutationFn: () => sdk.admin.orderEdit.request(id)"),
    );
  });
  for (const path of [
    "packages/core/src/admin/commerce/screens.js",
    "packages/quotation/src/admin/shared/commerce/screens.js",
    "packages/sales-proposals/src/admin/shared/commerce/screens.js",
  ]) {
    test(`generated ${path}: promotions use draft request and release Save on errors`, async () => {
      const generated = readFileSync(
        new URL(`../${path}`, import.meta.url),
        "utf8",
      );
      // Built output renames hook symbols. The guard checks that the original
      // global hook cannot be called by the actual PromotionForm body.
      const body = generated.slice(
        generated.indexOf("var PromotionForm ="),
        generated.indexOf(
          "var PromotionItem =",
          generated.indexOf("var PromotionForm ="),
        ),
      );
      assert.ok(body.includes("useDraftOrderRequestEdit(preview.id)"));
      assert.ok(!body.includes("useOrderEditRequest(preview.id)"));
      assert.ok(body.includes(".save(preview.id"));
      assert.ok(body.includes("finally"));
    });
  }
}

// Exercise the exact pipeline used by the standalone Core generator, including
// the public customer, request-error, lifecycle and row-saving adaptations.
test("public Core adaptations compose with the guarded promotion finalizer", async () => {
  const source = adaptCoreDraftRuntime(raw, "/native", "/core");
  const f = mount({ generated: source });
  await f.save();
  assert.deepEqual(f.events, ["draft-request", "draft-confirm", "close"]);
  assert.equal(f.closed, true);
  assert.ok(source.includes("mutationErrorReported = true;"));
  assert.ok(source.includes("useBoundDraftItemEditors(preview.id)"));
  assert.ok(source.includes('"aria-label": "Custom item title"'));
  const header = source.slice(
    source.indexOf("var Header = () => {"),
    source.indexOf("var ID$1 ="),
  );
  assert.ok(!header.includes("Transfer ownership"));
  assert.ok(!header.includes("Edit billing address"));
});
test("Core composition preserves the native section/version drift guards", () => {
  for (const changed of [
    raw.replace("@medusajs/draft-order 2.23.1", "@medusajs/draft-order 2.24.0"),
    raw.replace("var PromotionForm =", "var PromotionFormChanged ="),
    raw.replace("var PromotionItem =", "var PromotionItemChanged ="),
  ])
    assert.throws(
      () => adaptCoreDraftRuntime(changed, "/native", "/core"),
      /changed|version/i,
    );
});
