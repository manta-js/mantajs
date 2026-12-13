import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {resolve,dirname} from "node:path";
import {fileURLToPath} from "node:url";
test("the built plugin includes the audited native migration snapshot",async()=>{
 const root=process.env.MANTA_APPROVALS_SNAPSHOT_PACKAGE_ROOT??resolve(dirname(fileURLToPath(import.meta.url)),"..");
 const native=await readFile(resolve(root,".medusa/server/src/modules/approval/migrations/.snapshot-approval.json"));
 assert.equal(createHash("sha256").update(native).digest("hex"),"75f88f79ad085d5c67359a25479ef64f1e2e56085c0311414407c82536f9b1b7");
 const schema=JSON.parse(native.toString("utf8"));assert.equal(schema.name,"public");
 assert.deepEqual(schema.tables.map((row:{name:string})=>row.name).sort(),["approval","approval_budget","approval_outbox","approval_policy","approval_reservation","approval_settings","approval_status"]);
});
