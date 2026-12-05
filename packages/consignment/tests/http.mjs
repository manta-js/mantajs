import assert from "node:assert/strict";
import { api } from "../../../tests/consignment/environment.mjs";
const request = await api();
assert.equal((await request("/admin/consignment/stores")).status, 200);
console.log("PASS authenticated Consignment endpoint in target-owned consumer");
