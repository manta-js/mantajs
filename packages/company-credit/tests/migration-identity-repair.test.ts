import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { Migration } from "@medusajs/framework/mikro-orm/migrations";
import { Migration20261211120000 } from "../src/modules/company-credit/migrations/Migration20261211120000";
import { Migration20261211120001CompanyCreditRepair } from "../src/modules/company-credit/migrations/Migration20261211120001CompanyCreditRepair";

test("Company credit repair retains its full global identity and never owns historical rollback", async () => {
 const repair = new Migration20261211120001CompanyCreditRepair({} as any, { options: {} } as any);
 assert(repair instanceof Migration); assert.equal(repair.constructor.name, "Migration20261211120001CompanyCreditRepair");
 assert.notEqual(repair.constructor.name, "Migration20261211120000"); assert.equal(repair.isTransactional(), true);
 await repair.down(); assert.deepEqual(repair.getQueries(), []);
});
test("Company credit repair preserves every original SQL statement inside one guarded transaction", async () => {
 const original = new Migration20261211120000({} as any, { options: {} } as any);
 const repair = new Migration20261211120001CompanyCreditRepair({} as any, { options: {} } as any);
 await original.up(); await repair.up(); assert.equal(repair.getQueries().length, 1);
 const guarded = String(repair.getQueries()[0]);
 for (const statement of original.getQueries()) assert(guarded.includes(String(statement)), "Original SQL must remain exact");
 assert.match(guarded, /repair refused/); assert.doesNotMatch(guarded, /(?:insert into|update|delete from) mikro_orm_migrations/i);
});
