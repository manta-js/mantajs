import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

type Element = { type: unknown; props: Record<string, unknown> };
type Props = {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
};

// Execute the actual snapshot declaration, selected by AST rather than copying
// its algorithm. Only React's render/JSX boundary and visual helpers are stubbed.
const filename = resolve(__dirname, "../src/admin/commerce/draft-source.mjs");
const source = ts.createSourceFile(
  filename,
  readFileSync(filename, "utf8"),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.JS,
);
const declarations = source.statements
  .filter(ts.isVariableStatement)
  .flatMap((statement) => [...statement.declarationList.declarations])
  .filter((declaration) => declaration.name.getText(source) === "NumberInput");
assert.equal(
  declarations.length,
  1,
  "Expected the real NumberInput declaration",
);
const declaration = declarations[0];
assert.ok(
  declaration.initializer && ts.isCallExpression(declaration.initializer),
);
assert.equal(declaration.initializer.expression.getText(source), "forwardRef");
const jsx = (type: unknown, props: Record<string, unknown>): Element => ({
  type,
  props,
});
const NumberInput = runInNewContext(
  `const ${declaration.getText(source)}; NumberInput;`,
  {
    useTranslation: () => ({ t: (key: string) => key }),
    forwardRef: (render: unknown) => render,
    jsx,
    jsxs: jsx,
    clx: () => "",
    Minus: "Minus",
    Plus: "Plus",
  },
) as (props: Props) => Element;

function render(props: Props) {
  const tree = NumberInput(props);
  const children = tree.props.children as Element[];
  const input = children.find((child) => child.type === "input");
  assert.ok(input, "The component must render its actual number input");
  return {
    input: input.props as {
      min?: number;
      max?: number;
      step: number;
      onChange: (event: { target: { value: string } }) => void;
    },
    decrement: children[1].props as { onClick: () => void; disabled: boolean },
    increment: children[2].props as { onClick: () => void; disabled: boolean },
  };
}

test("draft quantity accepts 123 without an implicit maximum", () => {
  const changes: number[] = [];
  const { input, increment } = render({
    value: 123,
    onChange: (value) => changes.push(value),
  });
  input.onChange({ target: { value: "123" } });
  increment.onClick();
  assert.deepEqual(changes, [123, 124]);
  assert.equal(input.max, undefined);
  assert.equal(Boolean(increment.disabled), false);
});

test("an explicit maximum still rejects 123 and blocks increment at 100", () => {
  const changes: number[] = [];
  const { input, increment } = render({
    value: 100,
    max: 100,
    onChange: (value) => changes.push(value),
  });
  assert.equal(input.max, 100);
  input.onChange({ target: { value: "123" } });
  increment.onClick();
  assert.equal(changes.length, 0);
  assert.equal(increment.disabled, true);
  input.onChange({ target: { value: "100" } });
  assert.deepEqual(changes, [100]);
});

test("minimum, step and invalid-number handling remain in the real component", () => {
  const changes: number[] = [];
  const defaults = render({
    value: 0,
    onChange: (value) => changes.push(value),
  });
  assert.equal(defaults.input.min, 0);
  assert.equal(defaults.input.step, 1);
  assert.equal(defaults.decrement.disabled, true);
  defaults.input.onChange({ target: { value: "-1" } });
  defaults.input.onChange({ target: { value: "invalid" } });
  defaults.decrement.onClick();
  assert.equal(changes.length, 0);
  const bounded = render({
    value: 4,
    min: 2,
    max: 6,
    step: 2,
    onChange: (value) => changes.push(value),
  });
  assert.equal(bounded.input.step, 2);
  bounded.decrement.onClick();
  bounded.increment.onClick();
  bounded.input.onChange({ target: { value: "" } });
  bounded.input.onChange({ target: { value: "1" } });
  assert.deepEqual(changes, [2, 6, 2]);
});
