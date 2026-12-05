import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import { adaptBoundNegotiationDraft } from "../scripts/negotiation-native-draft-adapter.mjs";

const raw = readFileSync(
  new URL(
    "../packages/core/src/admin/commerce/draft-source.mjs",
    import.meta.url,
  ),
  "utf8",
);
const file = new URL("../scripts/native-draft-deletion.mjs", import.meta.url);
const adapter =
  !process.env.DRAFT_DELETE_BASELINE && existsSync(file)
    ? await import(file.href)
    : null;
function mount({
  confirm = false,
  permission = true,
  source = adapter ? adapter.adaptNativeDraftDeletion(raw) : raw,
} = {}) {
  const start = source.indexOf("var GeneralSection = ({ order }) => {");
  const end = source.indexOf(
    "// src/admin/components/draft-orders/json-view-section.tsx",
    start,
  );
  const events = [],
    prompts = [];
  const jsx = (type, props) => ({ type, props });
  const sandbox = {
    jsx,
    jsxs: jsx,
    useSpacePath: () => (path) => `/company${path}`,
    useNavigate: () => (path) => events.push(["navigate", path]),
    usePrompt: () => async (options) => {
      prompts.push(options);
      events.push(["prompt"]);
      return confirm;
    },
    usePermissions: () => ({
      hasPermission: (key) => key === "order:delete" && permission,
      hasAllPermissions: () => false,
    }),
    useDeleteDraftOrder: () => ({
      mutateAsync: async (id) => events.push(["delete", id]),
      isPending: false,
    }),
    useRegion: () => ({ region: null, isPending: false, isError: false }),
    getFullDate: () => "today",
    toast: { error: (message) => events.push(["error", message]) },
  };
  const code = source.slice(start, end);
  for (const [symbol] of code.matchAll(/\b[A-Z][\w$]*\b/g))
    if (!(symbol in sandbox)) sandbox[symbol] = symbol;
  const context = vm.createContext(sandbox);
  vm.runInContext(code, context);
  const tree = context.GeneralSection({
    order: {
      id: "draft_a",
      display_id: 7,
      created_at: "2026-12-05",
      sales_channel: { name: "Web" },
    },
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
  const menus = walk(tree).filter((node) => node.props?.groups);
  const action = menus
    .flatMap((menu) => menu.props.groups.flatMap((group) => group.actions))
    .find((item) => item.label === "Delete draft order");
  return { events, prompts, action };
}

test("Cancel in the deletion prompt performs no HTTP mutation or navigation", async () => {
  const f = mount();
  await f.action.onClick();
  assert.deepEqual(f.events, [["prompt"]]);
  assert.match(f.prompts[0].description, /permanently/i);
  assert.match(f.prompts[0].description, /cannot be undone/i);
});
test("confirming permanent deletion deletes the selected draft once and navigates", async () => {
  const f = mount({ confirm: true });
  await f.action.onClick();
  assert.deepEqual(f.events, [
    ["prompt"],
    ["delete", "draft_a"],
    ["navigate", "/company/draft-orders"],
  ]);
});
test("the native handler waits for the confirmation before any HTTP mutation", async () => {
  let answer;
  const decision = new Promise((resolve) => {
    answer = resolve;
  });
  const f = mount({ confirm: decision });
  const pending = f.action.onClick();
  await Promise.resolve();
  assert.deepEqual(f.events, [["prompt"]]);
  answer(true);
  await pending;
  assert.deepEqual(f.events, [
    ["prompt"],
    ["delete", "draft_a"],
    ["navigate", "/company/draft-orders"],
  ]);
});
test("native delete permission still controls the action", () => {
  assert.equal(mount({ permission: false }).action, undefined);
});
if (adapter) {
  test("bound negotiation drafts keep deletion unavailable after the adapter", () => {
    const source = adapter.adaptNativeDraftDeletion(
      adaptBoundNegotiationDraft(raw),
    );
    assert.equal(mount({ source }).action, undefined);
  });
  test("unknown native version or GeneralSection fails closed", () => {
    for (const source of [
      raw.replace(
        "@medusajs/draft-order 2.23.1",
        "@medusajs/draft-order 2.24.0",
      ),
      raw.replace(
        'const canDelete = hasPermission("order:delete");',
        "const canDelete = true;",
      ),
      raw.replace("var GeneralSection =", "var GeneralSectionChanged ="),
    ])
      assert.throws(
        () => adapter.adaptNativeDraftDeletion(source),
        /changed|version/i,
      );
  });
}
