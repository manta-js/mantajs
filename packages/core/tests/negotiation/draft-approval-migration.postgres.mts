import "reflect-metadata";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import pg from "pg";
import { Migration20261215120000DraftApprovalPolicy } from "../../src/modules/b2b-proposition-management/migrations/Migration20261215120000DraftApprovalPolicy.ts";

// Native PostgreSQL DDL contract on a minimal disposable table. This does not
// qualify full Medusa ORM initialization, native checkout, PSP or UI journeys.
assert.ok(readFileSync("/proc/self/cgroup", "utf8").includes("factory-job-"), "Factory required");
assert.equal(process.env.MANTA_DRAFT_APPROVAL_MIGRATION, "1", "Explicit disposable probe required");
const host = process.env.MANTA_DRAFT_APPROVAL_PGHOST;
assert.equal(host, "/home/olivier/FACTORY/CODE/TRAVAUX/MEDUSA/CONFIGURATION_STATIQUE_LANCEMENT_20261215/CORE/PG", "Only the owned Unix socket is allowed");
const database = "manta_draft_approval_migration";
const db = new pg.Client({ host, port: 5432, database, user: process.env.MANTA_DRAFT_APPROVAL_PGUSER ?? "manta_probe" });
const schema = `draft_approval_${randomUUID().replaceAll("-", "")}`;
const migration = new Migration20261215120000DraftApprovalPolicy({} as any, {} as any);
const checks: string[] = [];
await db.connect();
try {
 const isolation = (await db.query("select current_database() as name, inet_server_addr() as address, current_setting('listen_addresses') as listeners")).rows[0];
 assert.deepEqual(isolation, { name: database, address: null, listeners: "" });
 checks.push("private_database_unix_only");
 await db.query(`create schema "${schema}"`);
 await db.query(`set search_path to "${schema}"`);
 await db.query(`create table b2b_proposition_placement_attempt (id text primary key, role text not null check (role in ('admin','employee')), receipts jsonb not null, authority_hash text not null, snapshot_hash text not null)`);
 const receipt = { "mantajs.approvals": { id: "legacy_hold", budget_id: "old_budget", generation: 1 }, "finance.provider": { reference: "initial" } };
 await db.query("insert into b2b_proposition_placement_attempt values ($1,$2,$3,$4,$5)", ["legacy", "employee", JSON.stringify(receipt), "original_authority_hash", "original_snapshot_hash"]);
 const legacy = (await db.query("select * from b2b_proposition_placement_attempt where id='legacy'")).rows[0];
 const column = async () => (await db.query("select data_type,is_nullable,column_default from information_schema.columns where table_schema=$1 and table_name='b2b_proposition_placement_attempt' and column_name='approval_provider_ids'", [schema])).rows;
 await migration.up();
 const up = [...migration.getQueries()];
 assert.ok(up.length > 0);
 const execute = async (queries: typeof up) => { for (const sql of queries) await db.query(String(sql)); };
 await db.query("begin"); await execute(up); await db.query("rollback");
 assert.deepEqual(await column(), []);
 assert.deepEqual((await db.query("select * from b2b_proposition_placement_attempt")).rows, [legacy]);
 checks.push("native_ddl_transaction_rollback");
 await execute(up); await execute(up);
 assert.deepEqual(await column(), [{data_type:"jsonb",is_nullable:"YES",column_default:null}]);
 assert.deepEqual((await db.query("select * from b2b_proposition_placement_attempt where id='legacy'")).rows[0], {...legacy,approval_provider_ids:null});
 checks.push("up_twice_nullable_jsonb_legacy_receipts_hashes_preserved");
 const policy = {version:1,ids:["mantajs.approvals"]};
 await db.query("insert into b2b_proposition_placement_attempt values ($1,$2,$3,$4,$5,$6)", ["new", "employee", JSON.stringify(receipt), "new_authority_hash", "new_snapshot_hash", JSON.stringify(policy)]);
 assert.deepEqual((await db.query("select approval_provider_ids from b2b_proposition_placement_attempt where id='new'")).rows[0].approval_provider_ids, policy);
 await execute(up);
 assert.deepEqual((await db.query("select approval_provider_ids from b2b_proposition_placement_attempt where id='new'")).rows[0].approval_provider_ids, policy);
 checks.push("versioned_policy_roundtrip_repeated_up_does_not_replace_it");
 await assert.rejects(db.query("insert into b2b_proposition_placement_attempt values ('invalid','member','{}','hash','hash',null)"), (error: any) => error.code === "23514");
 checks.push("historical_employee_role_constraint_preserved");
 const beforeDown = (await db.query("select id,role,receipts,authority_hash,snapshot_hash from b2b_proposition_placement_attempt order by id")).rows;
 migration.reset(); await migration.down();
 await execute(migration.getQueries()); await execute(migration.getQueries());
 assert.deepEqual(await column(), []);
 assert.deepEqual((await db.query("select * from b2b_proposition_placement_attempt order by id")).rows, beforeDown);
 checks.push("down_twice_removes_only_new_column_and_preserves_rows_receipts_hashes");
 console.log(JSON.stringify({status:"passed",scope:"native PostgreSQL additive migration on a minimal disposable table; no full Medusa ORM claim",checks}));
} finally {
 await db.query("reset search_path").catch(() => undefined);
 await db.query(`drop schema if exists "${schema}" cascade`).catch(() => undefined);
 await db.end();
}
