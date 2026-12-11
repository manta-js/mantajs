import assert from "node:assert/strict";
import { test } from "node:test";
import { migrateRemoteTableQuery, remoteTablePrefix, remoteTableQuery } from "../src/admin/commerce/native-remote-table-query";

test("top-level URLs stay native while embedded lists isolate their state", () => {
  assert.equal(remoteTablePrefix("/admin/b2b/companies", "companies"), undefined);
  assert.equal(remoteTablePrefix("/admin/b2b/companies/C/carts", "carts"), "carts");
  assert.equal(remoteTablePrefix("/admin/b2b/draft-orders?fields=id", "draft_orders", ""), undefined);
  const query = remoteTableQuery(new URLSearchParams("q=other&carts_q=Buyer&carts_offset=40&carts_order=-updated_at&carts_company_id=C"), "carts", [{ key: "company_id" }], [{key:"updated_at"}], true);
  assert.deepEqual(query, {limit:20,offset:40,q:"Buyer",order:"-updated_at",company_id:"C"});
});
test("native date and multi-select filters serialize into real API bracket parameters", () => {
  const params = new URLSearchParams({created_at:JSON.stringify({$gte:"2026-12-01T00:00:00Z",$lte:"2026-12-11T23:59:59Z",$raw:"forbidden"}), status:"pending,approved"});
  assert.deepEqual(remoteTableQuery(params, undefined, [{key:"created_at",type:"date"},{key:"status",multiple:true}], [], true), {
    limit:20,offset:0,"created_at[$gte]":"2026-12-01T00:00:00Z","created_at[$lte]":"2026-12-11T23:59:59Z","status[0]":"pending","status[1]":"approved",
  });
  assert.deepEqual(remoteTableQuery(new URLSearchParams({offset:"-20",order:"total",created_at:'{"$gte":"bad"}'}),undefined,[{key:"created_at",type:"date"}],[{key:"updated_at"}],true),{limit:20,offset:0});
});
test("old table links migrate without overwriting native state or unrelated collections", () => {
  const params = new URLSearchParams({q:"native",other_offset:"60","table:companies":JSON.stringify({search:"old",pageIndex:2,sorting:{id:"name",desc:true},filtering:{status:["active"],hidden:"ignored"}})});
  const migrated=migrateRemoteTableQuery(params,"companies",undefined,["status"],["name"]);
  assert.ok(migrated);
  assert.equal(migrated.get("q"),"native");assert.equal(migrated.get("offset"),"40");assert.equal(migrated.get("order"),"-name");assert.equal(migrated.get("status"),"active");
  assert.equal(migrated.get("other_offset"),"60");assert.equal(migrated.has("hidden"),false);assert.equal(migrated.has("table:companies"),false);
  assert.equal(params.has("table:companies"),true,"migration must not mutate router state in render");
});


test("single-value filters retain commas while multiple selections retain their native CSV contract", () => {
  const params = new URLSearchParams({city:"Washington, D.C.", status:"pending,approved"});
  assert.deepEqual(remoteTableQuery(params, undefined, [{key:"city",type:"select",multiple:false},{key:"status",type:"select",multiple:true}], [], true), {
    limit:20,offset:0,city:"Washington, D.C.","status[0]":"pending","status[1]":"approved",
  });
});
