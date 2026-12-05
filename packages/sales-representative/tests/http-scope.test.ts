import assert from "node:assert/strict";
import { test } from "node:test";
import { reports, profile, assertUnrestricted } from "../src/lib/admin";
function fixture(current: any, selection: any = {}, query: any = {}) {
  const calls: any[] = [];
  const sales = {
    getProfile: async () => current,
    report: async (input: any) => {
      calls.push(input);
      return { rows: [], totals: [] };
    },
    portfolio: async () => ({ companies: [] }),
  };
  const req: any = {
    auth_context: { actor_type: "user", actor_id: "alice" },
    query,
    params: { user_id: "alice" },
    scope: {
      resolve: (name: string) => {
        if (name === "sales_representative") return sales;
        if (name === "manta_sales_request_scope")
          return {
            actor_id: "alice",
            restricted: current?.mode === "restricted",
            ...selection,
          };
        throw new Error(name);
      },
    },
  };
  const res: any = { json: (body: any) => body };
  return { req, res, calls };
}
test("reports keep the selected representative after the common guard strips query parameters", async () => {
  const { req, res, calls } = fixture(
    null,
    { user_ids: ["bob"] },
    { view: "historical" },
  );
  await reports(req, res);
  assert.equal(calls[0].user_id, "bob");
});
test("restricted historical reports always keep current-company visibility", async () => {
  const { req, res, calls } = fixture(
    { user_id: "alice", mode: "restricted", active: true },
    { user_ids: ["alice"] },
    { view: "historical" },
  );
  await reports(req, res);
  assert.equal(calls[0].visible_user_id, "alice");
});
test("restricted users cannot open another portfolio or change mode", async () => {
  const { req, res } = fixture({
    user_id: "alice",
    mode: "restricted",
    active: true,
  });
  req.params.user_id = "bob";
  await assert.rejects(() => profile(req, res), /Another portfolio/);
  await assert.rejects(() => assertUnrestricted(req), /cannot manage/);
});
test("inactive profiles cannot become unprofiled unrestricted admins", async () => {
  const { req, res } = fixture({
    user_id: "alice",
    mode: "restricted",
    active: false,
  });
  await assert.rejects(() => reports(req, res), /inactive/);
  await assert.rejects(() => assertUnrestricted(req), /cannot manage/);
});
