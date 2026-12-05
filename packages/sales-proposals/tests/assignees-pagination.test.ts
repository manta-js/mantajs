import assert from "node:assert/strict";
import { test } from "node:test";
import * as resources from "../src/admin/shared/lib/api";

test("follow-up assignees include users beyond the first native page", async () => {
  const previous = globalThis.fetch;
  const calls: string[] = [];
  globalThis.fetch = async (input) => {
    const path = String(input); calls.push(path);
    const offset = Number(new URL(path, "http://local").searchParams.get("offset") || 0);
    const users = Array.from({length: offset === 0 ? 100 : 1}, (_, index) => ({id: `user_${offset + index}`, first_name: `Owner ${offset + index}`}));
    return new Response(JSON.stringify({users, count:101}), {status:200, headers:{"Content-Type":"application/json"}});
  };
  try {
    assert.equal(typeof (resources as any).loadAssignees, "function", "a paginated assignee loader must exist");
    const result = await (resources as any).loadAssignees("/admin/users?limit=100");
    assert.equal(result.users.length, 101);
    assert.equal(result.users.at(-1).id, "user_100");
    assert.equal(calls.length, 2);
    assert.match(calls[1], /offset=100/);
  } finally { globalThis.fetch = previous; }
});
