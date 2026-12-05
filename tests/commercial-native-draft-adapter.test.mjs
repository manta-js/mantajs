import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { adaptBoundNegotiationDraft } from "../scripts/negotiation-native-draft-adapter.mjs";
const source = await readFile(
  new URL(
    "../packages/core/src/admin/commerce/draft-source.mjs",
    import.meta.url,
  ),
  "utf8",
);

test("a bound negotiation cannot delete, convert, or change its native draft sales channel even with full native permissions", () => {
  const adapted = adaptBoundNegotiationDraft(source);
  const start = adapted.indexOf("var GeneralSection = ({ order }) => {");
  const end = adapted.indexOf(
    "// src/admin/components/draft-orders/json-view-section.tsx",
    start,
  );
  const jsx = (type, props) => ({ type, props });
  const context = vm.createContext({
    jsx,
    jsxs: jsx,
    useSpacePath: () => (path) => path,
    useNavigate: () => () => {
      throw Error("Unexpected navigation");
    },
    usePermissions: () => ({
      hasPermission: () => true,
      hasAllPermissions: () => true,
    }),
    useDeleteDraftOrder: () => ({
      mutateAsync: () => {
        throw Error("Unexpected delete");
      },
      isPending: false,
    }),
    useRegion: () => ({
      region: { id: "reg_a", name: "France" },
      isPending: false,
    }),
    EDIT_DRAFT_ORDER_SALES_CHANNEL_PERMISSIONS: ["order:update"],
    getFullDate: () => "Dec 3, 2026",
    ...Object.fromEntries(
      [
        "Container",
        "Heading",
        "Copy",
        "Badge",
        "Link",
        "Skeleton",
        "Text",
        "ActionMenu",
        "Channels",
        "Trash",
      ].map((name) => [name, name]),
    ),
  });
  vm.runInContext(adapted.slice(start, end), context);
  const result = context.GeneralSection({
    order: {
      id: "draft_a",
      region_id: "reg_a",
      display_id: 17,
      sales_channel: { name: "B2B" },
    },
  });
  const menus = [];
  function visit(value) {
    if (!value || typeof value !== "object") return;
    if (value.type === "ActionMenu") menus.push(value);
    for (const child of Object.values(value)) {
      if (Array.isArray(child)) child.forEach(visit);
      else visit(child);
    }
  }
  visit(result);
  assert.equal(
    menus.length,
    0,
    "No destructive or identity-changing action remains in the bound draft header",
  );
  const footerStart = adapted.indexOf("const Footer = () => null;");
  const footerEnd = adapted.indexOf(
    "// src/admin/routes/draft-orders/[id]/page.tsx",
    footerStart,
  );
  vm.runInContext(
    adapted.slice(footerStart, footerEnd) + ";globalThis.renderFooter = Footer",
    context,
  );
  assert.equal(
    context.renderFooter({ order: { id: "draft_a" } }),
    null,
    "The native Convert to order action cannot bypass confirmation",
  );
});
test("an upstream change is rejected for review instead of dropping the safety guard", () => {
  assert.throws(
    () =>
      adaptBoundNegotiationDraft(
        source.replace(
          'hasPermission("order:delete")',
          'hasPermission("order:update")',
        ),
      ),
    /review its scoped adapters/,
  );
  assert.throws(
    () =>
      adaptBoundNegotiationDraft(
        source.replace(
          "@medusajs/draft-order 2.23.1",
          "@medusajs/draft-order 2.24.0",
        ),
      ),
    /version changed/,
  );
});

function activityFixture(generated, result, allowed = true) {
  const start = generated.indexOf(
    "var ActivityItem = ({ item, isFirst = false }) => {",
  );
  const end = generated.indexOf("function renderContent(content)", start);
  assert.ok(start >= 0 && end > start, "Keep the real native ActivityItem");
  const code = generated.slice(start, end);
  const calls = [];
  const jsx = (type, props) => ({ type, props });
  const values = {
    getFullDate: () => "now",
    getRelativeDate: () => "now",
    renderContent: (value) => value,
  };
  for (const [name] of code.matchAll(
    /\b(?:usePermissions|useUser|jsx|jsxs|clx|Text|Link|Tooltip|Avatar|Skeleton)\d*\b/g,
  )) {
    values[name] = /^usePermissions/.test(name)
      ? () => ({ hasPermission: () => allowed })
      : /^useUser/.test(name)
        ? (...args) => {
            calls.push(args);
            return result;
          }
        : /^jsx/.test(name)
          ? jsx
          : /^clx/.test(name)
            ? (...args) => args.join(" ")
            : name;
  }
  const context = vm.createContext(values);
  vm.runInContext(code, context);
  return {
    calls,
    render: () =>
      context.ActivityItem({
        item: {
          userId: "outside_portfolio_creator",
          label: "Draft updated",
          content: "Quantity changed",
          timestamp: "2026-12-03T00:00:00Z",
        },
      }),
  };
}
for (const [name, relative] of [
  ["Core", "../packages/core/src/admin/commerce/screens.js"],
  [
    "Quotation Admin",
    "../packages/quotation/src/admin/shared/commerce/screens.js",
  ],
  [
    "Sales Proposals Admin",
    "../packages/sales-proposals/src/admin/shared/commerce/screens.js",
  ],
]) {
  const generated = await readFile(new URL(relative, import.meta.url), "utf8");
  test(`${name}: optional actor 403 hides actor attribution without blocking the native draft`, () => {
    const error = Object.assign(
      new Error("Creator is outside the accessible directory"),
      { status: 403 },
    );
    const fixture = activityFixture(generated, {
      user: {
        id: "outside_portfolio_creator",
        first_name: "Private",
        last_name: "Creator",
      },
      isPending: false,
      isError: true,
      error,
    });
    const rendered = fixture.render();
    assert.equal(fixture.calls[0][0], "outside_portfolio_creator");
    assert.equal(
      fixture.calls[0][2].enabled,
      true,
      "Real native permission check remains in effect",
    );
    assert.match(JSON.stringify(rendered), /Draft updated/);
    assert.match(JSON.stringify(rendered), /Quantity changed/);
    assert.match(JSON.stringify(rendered), /now/);
    assert.doesNotMatch(
      JSON.stringify(rendered),
      /Private|Creator|settings\/users|"By"/,
      "No stale actor data or endless actor skeleton after a forbidden lookup",
    );
  });
  test(`${name}: a permitted actor name and link remain native`, () => {
    const fixture = activityFixture(generated, {
      user: {
        id: "outside_portfolio_creator",
        first_name: "Alice",
        last_name: "Merchant",
      },
      isPending: false,
      isError: false,
    });
    assert.match(JSON.stringify(fixture.render()), /Alice/);
    assert.match(
      JSON.stringify(fixture.render()),
      /settings\/users\/outside_portfolio_creator/,
    );
    const deniedByNativePermission = activityFixture(
      generated,
      { isPending: true, isError: false },
      false,
    );
    assert.doesNotMatch(
      JSON.stringify(deniedByNativePermission.render()),
      /settings\/users|"By"/,
    );
    assert.equal(deniedByNativePermission.calls[0][2].enabled, false);
  });
  for (const status of [401, 500]) {
    test(`${name}: actor ${status} still propagates to native authentication/error handling`, () => {
      const error = Object.assign(new Error(`Native actor failure ${status}`), {
        status,
      });
      assert.throws(
        () =>
          activityFixture(generated, {
            isPending: false,
            isError: true,
            error,
          }).render(),
        (actual) => actual === error,
      );
    });
  }
  test(`${name}: the native draft's own 403 remains fatal`, () => {
    const start = generated.indexOf("var Items = () => {");
    const end = generated.indexOf("var ItemsForm =", start);
    const code = generated.slice(start, end);
    assert.ok(start >= 0 && end > start);
    const error = Object.assign(new Error("Forbidden draft"), { status: 403 });
    const context = {
      useParams: () => ({ id: "own_draft" }),
      keepPreviousData: () => {},
    };
    for (const [symbol] of code.matchAll(
      /\b(?:useParams|keepPreviousData|useOrderPreview|useInitiateOrderEdit|useDraftOrder|useCancelOrderEdit)\d*\b/g,
    )) {
      context[symbol] = /^useParams/.test(symbol)
        ? () => ({ id: "own_draft" })
        : /^keepPreviousData/.test(symbol)
          ? () => {}
          : /^useDraftOrder/.test(symbol)
            ? () => ({ isError: true, error })
            : /^useOrderPreview/.test(symbol)
              ? () => ({ order: { id: "own_draft" }, isPending: false })
              : () => ({});
    }
    const sandbox = vm.createContext(context);
    vm.runInContext(code, sandbox);
    assert.throws(
      () => sandbox.Items(),
      (actual) => actual === error,
    );
  });
}

test("the optional actor adapter rejects unreviewed upstream changes instead of hiding other errors", async () => {
  const { adaptNativeActivityActorDisclosure } =
    await import("../scripts/native-activity-actor-disclosure.mjs");
  assert.throws(
    () =>
      adaptNativeActivityActorDisclosure(
        source.replace(
          'const showUser = !!item.userId && hasPermission("user:read");',
          "const showUser = false;",
        ),
      ),
    /review its disclosure adapter/,
  );
  assert.throws(
    () =>
      adaptNativeActivityActorDisclosure(
        source.replace(
          "@medusajs/draft-order 2.23.1",
          "@medusajs/draft-order 2.24.0",
        ),
      ),
    /review its disclosure adapter/,
  );
});
