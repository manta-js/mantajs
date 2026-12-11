import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import {Migration} from "@medusajs/framework/mikro-orm/migrations";
import {Migration20261211170000} from "../src/modules/b2b-core/migrations/Migration20261211170000";
test("legacy credential migration is native, transactional, timestamp preserving and never restores secrets on rollback",async()=>{
 const migration=new Migration20261211170000({}as any,{options:{}}as any);assert(migration instanceof Migration);assert.equal(migration.isTransactional(),true);
 await migration.up();const sql=String(migration.getQueries()[0]);assert.equal(migration.getQueries().length,1);
 assert.match(sql,/customer.id = buyer.customer_id/);assert.match(sql,/max\(buyer.revoked_at\)/);assert.match(sql,/invitation.company_id = revoked_credentials.company_id/);assert.match(sql,/token_issued_at <= revoked_credentials.cutoff/);assert.match(sql,/invitation.status = 'pending'/);
 assert.doesNotMatch(sql,/update (?:customer|b2b_buyer)|updated_at\s*=|token_issued_at\s*=|statement_timestamp|now\(\)/i);
 migration.reset();await migration.down();assert.deepEqual(migration.getQueries(),[]);
});
