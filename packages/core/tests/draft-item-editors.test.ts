import assert from "node:assert/strict";
import { test } from "node:test";
import { createDraftItemEditors } from "../src/admin/commerce/draft-item-editors";
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
const editor = (events: string[], name: string, valid = true) => ({
  validate: async () => {
    events.push(`validate:${name}`);
    return valid;
  },
  commit: async () => {
    events.push(`commit:${name}`);
  },
});
test("validate every open row before any commit; await each native write before finalization", async () => {
  const r = createDraftItemEditors("A"),
    events: string[] = [],
    gate = deferred();
  r.register("A", "variant", {
    ...editor(events, "variant"),
    commit: async () => {
      events.push("commit:variant");
      await gate.promise;
    },
  });
  r.register("A", "custom", editor(events, "custom"));
  const save = r.save("A", async () => {
    events.push("request+confirm");
  });
  await new Promise(setImmediate);
  assert.deepEqual(events, [
    "validate:variant",
    "validate:custom",
    "commit:variant",
  ]);
  gate.resolve();
  await save;
  assert.deepEqual(events, [
    "validate:variant",
    "validate:custom",
    "commit:variant",
    "commit:custom",
    "request+confirm",
  ]);
});
test("invalidity is collected on all forms and no native write/finalization starts", async () => {
  const r = createDraftItemEditors("A"),
    events: string[] = [];
  r.register("A", "one", editor(events, "one", false));
  r.register("A", "two", editor(events, "two"));
  await assert.rejects(
    r.save("A", async () => {
      events.push("final");
    }),
    /invalid/,
  );
  assert.deepEqual(events, ["validate:one", "validate:two"]);
});
test("native commit failure stops later writes and confirmation; retry is not locked", async () => {
  const r = createDraftItemEditors("A"),
    events: string[] = [];
  let fail = true;
  r.register("A", "one", {
    ...editor(events, "one"),
    commit: async () => {
      if (fail) throw Error("Native 409");
      events.push("commit:one");
    },
  });
  r.register("A", "two", editor(events, "two"));
  await assert.rejects(
    r.save("A", async () => {
      events.push("final");
    }),
    /409/,
  );
  assert.deepEqual(events, ["validate:one", "validate:two"]);
  fail = false;
  await r.save("A", async () => {
    events.push("final");
  });
  assert.equal(events.at(-1), "final");
});
test("same line ids in independent draft registries never cross drafts", async () => {
  const a = createDraftItemEditors("A"),
    b = createDraftItemEditors("B"),
    ae: string[] = [],
    be: string[] = [];
  a.register("A", "line", editor(ae, "A"));
  b.register("B", "line", editor(be, "B"));
  assert.throws(
    () => a.register("B", "line", editor(ae, "wrong")),
    /another draft/,
  );
  await assert.rejects(
    a.save("B", async () => {
      ae.push("wrong-final");
    }),
    /another draft/,
  );
  await a.save("A", async () => {
    ae.push("final:A");
  });
  assert.equal(be.length, 0);
  await b.save("B", async () => {
    be.push("final:B");
  });
  assert.deepEqual(ae, ["validate:A", "commit:A", "final:A"]);
});
test("two Save gestures share one in-flight operation including finalization", async () => {
  const r = createDraftItemEditors("A"),
    gate = deferred(),
    events: string[] = [];
  r.register("A", "one", editor(events, "one"));
  const a = r.save("A", async () => {
    events.push("final");
    await gate.promise;
  });
  const b = r.save("A", async () => {
    events.push("duplicate-final");
  });
  assert.equal(a, b);
  await new Promise(setImmediate);
  assert.equal(r.saving, true);
  gate.resolve();
  await a;
  assert.deepEqual(events, ["validate:one", "commit:one", "final"]);
  assert.equal(r.saving, false);
});
test("unmount during a native write prevents request/confirm and a fresh mount may retry", async () => {
  const r = createDraftItemEditors("A"),
    gate = deferred(),
    events: string[] = [];
  r.register("A", "one", {
    ...editor(events, "one"),
    commit: () => gate.promise,
  });
  const save = r.save("A", async () => {
    events.push("final");
  });
  await new Promise(setImmediate);
  r.dispose();
  gate.resolve();
  await assert.rejects(save, /mounted|changed/);
  assert.ok(!events.includes("final"));
  r.activate();
  await r.save("A", async () => {
    events.push("fresh-final");
  });
  assert.equal(events.at(-1), "fresh-final");
});
test("stale cleanup cannot unregister its replacement; newly opened rows prevent stale confirmation", async () => {
  const r = createDraftItemEditors("A"),
    events: string[] = [];
  const clean = r.register("A", "line", editor(events, "old"));
  r.register("A", "line", editor(events, "new"));
  clean();
  await r.save("A", async () => {
    events.push("final");
  });
  assert.deepEqual(events, ["validate:new", "commit:new", "final"]);
  r.register("A", "line", {
    validate: async () => true,
    commit: async () => {
      r.register("A", "new-row", editor(events, "late"));
    },
  });
  await assert.rejects(
    r.save("A", async () => {
      events.push("bad-final");
    }),
    /changed/,
  );
  assert.ok(!events.includes("bad-final"));
});

test("invalid fields regain native focus only after the save lock is released", async () => {
  const r = createDraftItemEditors("A");
  let focused = false;
  r.register("A", "invalid", {
    validate: async () => false,
    commit: async () => {
      throw Error("No write allowed");
    },
    focusInvalid: () => {
      assert.equal(r.saving, false);
      focused = true;
    },
  });
  await assert.rejects(
    r.save("A", async () => {
      throw Error("No confirmation allowed");
    }),
    /invalid/,
  );
  assert.equal(focused, true);
});
