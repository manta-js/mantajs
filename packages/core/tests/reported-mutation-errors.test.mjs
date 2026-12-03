import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { adaptReportedDraftMutationErrors } from "../../../scripts/adapt-reported-mutation-errors.mjs";
const source = await readFile(new URL("../src/admin/commerce/draft-source.mjs", import.meta.url), "utf8");
const adapted = adaptReportedDraftMutationErrors(source);
const calls = [...adapted.matchAll(/let mutationErrorReported = false;\n\t\tawait (?:convertDraftOrder|mutateAsync)[\s\S]*?\.catch\(\(error\) => \{ if \(!mutationErrorReported\) throw error; \}\);/g)].map((match) => match[0]);
assert.equal(calls.length, 2, "Only the two known native handlers are adapted");
for (const [index, call] of calls.entries()) {
  test(`Native reported mutation ${index} consumes the displayed failure and permits retry`, async () => {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const run = new AsyncFunction("mutateAsync", "convertDraftOrder", "parsedData", "toast", "handleSuccess", "navigate", "spacePath", "order", call);
    let attempts = 0, toasts = 0, successes = 0;
    const mutation = async (_data, callbacks) => {
      if (++attempts === 1) { const error = new Error("Request failed"); callbacks.onError(error); throw error; }
      callbacks.onSuccess(); return {};
    };
    const args = [mutation, mutation, { key: "retained form value" }, { error: () => { toasts++; }, success: () => undefined }, () => { successes++; }, () => { successes++; }, (value) => value, { id: "order_test" }];
    await run(...args);
    assert.equal(toasts, 1);
    assert.equal(successes, 0);
    await run(...args);
    assert.equal(successes, 1);
    const unexpected = async () => { throw new Error("Unexpected unreported failure"); };
    await assert.rejects(() => run(unexpected, unexpected, ...args.slice(2)), /Unexpected unreported failure/);
  });
}
test("Native handler drift fails explicitly instead of adding a global error catcher", () => {
  assert.throws(() => adaptReportedDraftMutationErrors(source.replace("await convertDraftOrder(void 0, {", "await renamedMutation(void 0, {")), /changed/);
});
