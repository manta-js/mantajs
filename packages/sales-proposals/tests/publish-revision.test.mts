import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import i18next from "i18next";
import { createRequire } from "node:module";
const { default: resources } = createRequire(import.meta.url)(
  "../src/admin/i18n/index.ts",
) as typeof import("../src/admin/i18n/index.ts");

const { outputText } = ts.transpileModule(
  readFileSync(
    new URL(
      "../src/admin/shared/components/publish-revision.tsx",
      import.meta.url,
    ),
    "utf8",
  ),
  {
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
);

for (const notify of [true,false]) test("publication sends the email choice independently of the message: "+notify, async () => {
  const i18n = i18next.createInstance();
  await i18n.init({ resources, lng: "en", fallbackLng: "en" });
  i18n.addResource(
    "fa",
    "translation",
    "b2b.negotiations.publishVersion",
    "انتشار نسخه {{version}}",
  );
  const state: any[] = [];
  const buttons: any[] = [];
  const requests: any[] = [];
  let index = 0,

    refreshed = 0,
    expiry: any,
    message: any,
    email: any;
  function render(type: string, props: any) {
    if (type === "Button") buttons.push(props);
    if (props.id === "proposal-expiry") expiry = props;
    if (props.id === "publication-message") message = props;
    if (props.id === "publication-email") email = props;
    return { type, props };
  }
  const deps = {
    jsx: render,
    jsxs: render,
    Prompt: {},
    Button: "Button",
    useTranslation: () => ({ i18n, t: i18n.t.bind(i18n) }),
    useRef: () => ({ current: false }),
    useState: (value: any) => {
      const i = index++;
      if (i >= state.length)
        state.push(typeof value === "function" ? value() : value);
      return [
        state[i],
        (next: any) => {
          state[i] = next;
        },
      ];
    },
    api: async (...args: any[]) => {
      requests.push(args);
      return { email: { state: notify ? "submitted" : "skipped" } };
    },
  };
  const component = runInNewContext(outputText + ";exports.PublishRevision", {
    exports: {},
    require: () => deps,
  });
  function draw(shareDraft?: (...args: any[]) => Promise<any>) {
    index = 0;
    buttons.length = 0;
    component({
      version: 1,
      p: { revision: 2 },
      path: "/offer",
      shareDraft,

      emailEnabled: true,
      onPublished: () => refreshed++,
    });
    return buttons.at(-1);
  }
  await i18n.changeLanguage("fa-IR");
  draw();
  assert.equal(buttons[0].children, "انتشار نسخه 1");
  await i18n.changeLanguage("en");
  draw();
  assert.equal(buttons[0].children, "Publish version 1");
  message.onChange({ target: { value: "  See updated price  " } });
  assert.equal(email.checked, true);
  if (!notify) email.onCheckedChange(false);
  await draw().onClick();
  assert.equal(refreshed, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(requests)), [
    [
      "/offer/publish",
      "POST",
      { revision: 2, expires_at: null, notify_email: notify, message: "See updated price" },
    ],
  ]);

  const converted: any[] = [];
  const convert = async (...args: any[]) => {
    converted.push(args);
    return { email: { state: notify ? "submitted" : "skipped" } };
  };
  const confirmation = draw(convert);
  assert.equal(buttons[0].variant, "secondary");
  assert.equal(buttons[0].children, "Convert to proposal");
  assert.equal(confirmation.children, buttons[0].children);
  expiry.onChange(new Date(0));
  await draw(convert).onClick();
  assert.equal(converted.length, 0);
  const future = new Date(Date.now() + 86400000);
  expiry.onChange(future);
  await draw(convert).onClick();
  assert.deepEqual(converted, [["See updated price", future.toISOString(), notify]]);
});
