import { Migration20261028180000 } from "../packages/bank-transfer/src/modules/bank-transfer/migrations/Migration20261028180000.ts";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import path from "node:path";
import pg from "pg";
import { Migration20261027234443 } from "../packages/b2b-company-payment-options/src/modules/b2b-company-payment-options/migrations/Migration20261027234443.ts";
import { Migration20261028001832 } from "../packages/b2b-company-payment-options/src/modules/b2b-company-payment-options/migrations/Migration20261028001832.ts";
import { Migration20261028113000 } from "../packages/b2b-company-payment-options/src/modules/b2b-company-payment-options/migrations/Migration20261028113000.ts";
import { Migration20261027234444 } from "../packages/b2b-proposition-management/src/modules/b2b-proposition-management/migrations/Migration20261027234444.ts";
import { Migration20261028110000 } from "../packages/b2b-proposition-management/src/modules/b2b-proposition-management/migrations/Migration20261028110000.ts";
import { Migration20261028120001 } from "../packages/b2b-proposition-management/src/modules/b2b-proposition-management/migrations/Migration20261028120001.ts";

import { Migration20261028140000 } from "../packages/b2b-company-payment-options/src/modules/b2b-company-payment-options/migrations/Migration20261028140000.ts";

async function main() {
  const root = path.resolve(__dirname, "..");
  process.loadEnvFile(path.join(root, "apps/demo-backend/.env"));
  const database = new URL(process.env.DATABASE_URL!);
  assert.ok(
    ["localhost", "127.0.0.1"].includes(database.hostname) &&
      database.pathname === "/medusa_b2b_demo",
    "Migration proof requires the dedicated local synthetic database",
  );
  const schema = `b2b_rollback_proof_${randomBytes(10).toString("hex")}`;
  assert.match(schema, /^[a-z_0-9]+$/);
  const client = new pg.Client({ connectionString: database.toString() });
  const policy = {
    id: "policy_rollback_proof",
    company_id: "company_rollback_proof",
    version: 7,
    methods: [
      {
        code: "legacy_card",
        provider_id: "pp_synthetic",
        kind: "immediate",
        label: "Synthetic prior grant",
      },
    ],
  };
  const apply = async (
    MigrationClass: typeof Migration20261027234443,
    direction: "up" | "down",
  ) => {
    const scope = await client.query(
      "select current_schemas(false)::text[] as schemas",
    );
    assert.deepEqual(scope.rows[0].schemas, [schema]);
    const migration = new MigrationClass(undefined as any, undefined as any);
    await migration[direction]();
    for (const sql of migration.getQueries()) {
      assert.equal(typeof sql, "string");
      await client.query(sql as string);
    }
  };
  const readPolicy = async () => {
    const exists = await client.query(
      "select to_regclass($1) is not null as present",
      [`${schema}.b2b_company_payment_policy`],
    );
    assert.equal(exists.rows[0].present, true, "Earlier policy table survives");
    const row = await client.query(
      "select id, company_id, version, methods from b2b_company_payment_policy where id = $1",
      [policy.id],
    );
    assert.deepEqual(row.rows, [policy], "Existing commercial grant survives");
  };
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET LOCAL search_path TO "${schema}"`);
    await apply(Migration20261027234443, "up");
    await client.query(
      "insert into b2b_company_payment_policy (id, company_id, version, methods) values ($1, $2, $3, $4::jsonb)",
      [
        policy.id,
        policy.company_id,
        policy.version,
        JSON.stringify(policy.methods),
      ],
    );
    await apply(Migration20261028001832, "up");
    await readPolicy();
    await apply(Migration20261028001832, "down");
    await readPolicy();
    const tables = await client.query(
      "select table_name from information_schema.tables where table_schema = $1 order by table_name",
      [schema],
    );
    assert.deepEqual(
      tables.rows.map((r) => r.table_name),
      ["b2b_company_payment_policy"],
    );
    await apply(Migration20261028001832, "up");
    await readPolicy();
    await apply(Migration20261027234444, "up");
    await client.query(
      "insert into b2b_proposition (id,company_id,customer_id,draft_order_id,status,revision) values ('legacy_quote','company_rollback_proof','alice','legacy_draft','published',7)",
    );
    const quoteRow = async () => {
      const result = await client.query(
        "select id,status,revision from b2b_proposition where id='legacy_quote'",
      );
      assert.deepEqual(result.rows, [
        { id: "legacy_quote", status: "published", revision: 7 },
      ]);
    };
    for (const MigrationClass of [
      Migration20261028113000,
      Migration20261028110000,
    ]) {
      await apply(MigrationClass, "up");
      await readPolicy();
      await quoteRow();
      if (MigrationClass === Migration20261028110000) {
        for (const status of [
          "requested",
          "customer_rejected",
          "merchant_rejected",
        ]) {
          await client.query(
            "insert into b2b_proposition (id,company_id,customer_id,draft_order_id,status,revision,origin,source_cart_id) values ($1,'company_rollback_proof','alice',$2,$3,3,'customer','source_cart')",
            [status, `draft_${status}`, status],
          );
        }
        await client.query(
          "insert into b2b_quote_message (id,quote_id,author_id,author_type,revision,text) values ('message_rollback','requested','alice','customer',3,'Stored request discussion')",
        );
      }
      await apply(MigrationClass, "down");
      await readPolicy();
      await quoteRow();
      await apply(MigrationClass, "up");
      await readPolicy();
      await quoteRow();
      if (MigrationClass === Migration20261028110000) {
        const rows = await client.query(
          "select status,revision,origin,source_cart_id from b2b_proposition where id <> 'legacy_quote'",
        );
        assert.equal(rows.rowCount, 3);
        for (const row of rows.rows)
          assert.deepEqual(row, {
            status: "withdrawn",
            revision: 3,
            origin: "merchant",
            source_cart_id: null,
          });
        assert.equal(
          (
            await client.query(
              "select count(*)::int as total from b2b_quote_message",
            )
          ).rows[0].total,
          0,
          "Downgrade removes new discussion data; it does not restore it on reapply",
        );
      }
    }
    await apply(Migration20261028120001, "up");
    await quoteRow();
    await apply(Migration20261028120001, "down");
    await quoteRow();
    await apply(Migration20261028120001, "up");
    await quoteRow();
    await apply(Migration20261028140000, "up");
    await client.query(
      "insert into b2b_bank_transfer_setting (id,scope,settings) values ('proof-settings','shop','{\"enabled\":true}'::jsonb)",
    );
    await client.query(
      "insert into b2b_bank_transfer_proof (id,order_id,company_id,customer_id,filename,mime_type,size,content_base64,sha256,commercial_digest) values ('proof','order','company','alice','proof.pdf','application/pdf',1,'QQ==','digest','commercial')",
    );
    await client.query(
      "insert into b2b_bank_transfer_submission (id,order_id,company_id,customer_id,settings,proof_id) values ('submission','order','company','alice','{}'::jsonb,'proof')",
    );
    await readPolicy();
    await quoteRow();
    await apply(Migration20261028180000, "up");
    const transferredProof = (
      await client.query(
        "select id,resource_type,resource_id,customer_id,content_base64,sha256,commercial_digest from bank_transfer_proof",
      )
    ).rows;
    assert.deepEqual(transferredProof, [
      {
        id: "proof",
        resource_type: "order",
        resource_id: "order",
        customer_id: "alice",
        content_base64: "QQ==",
        sha256: "digest",
        commercial_digest: "commercial",
      },
    ]);
    assert.equal(
      (
        await client.query(
          "select proof_id from bank_transfer_submission where id='submission'",
        )
      ).rows[0].proof_id,
      "proof",
    );
    await client.query(
      "update bank_transfer_setting set settings=jsonb_set(settings,'{instructions}','\"New receiver\"'::jsonb)",
    );
    await apply(Migration20261028180000, "up");
    assert.equal(
      (
        await client.query(
          "select settings->>'instructions' as instructions from bank_transfer_setting",
        )
      ).rows[0].instructions,
      "New receiver",
      "Reapplying extraction must not overwrite newer bank settings",
    );
    await apply(Migration20261028180000, "down");
    assert.equal(
      (
        await client.query(
          "select content_base64 from b2b_bank_transfer_proof where id='proof'",
        )
      ).rows[0].content_base64,
      "QQ==",
      "Legacy bank evidence remains archived after extraction rollback",
    );
    await apply(Migration20261028140000, "down");
    await readPolicy();
    await quoteRow();
    await apply(Migration20261028140000, "up");
    for (const table of [
      "b2b_bank_transfer_setting",
      "b2b_bank_transfer_proof",
      "b2b_bank_transfer_submission",
    ]) {
      assert.equal(
        (await client.query(`select count(*)::int as count from ${table}`))
          .rows[0].count,
        0,
        "Bank downgrade removes feature data; reapply does not restore private proofs",
      );
    }
  } finally {
    await client.query("ROLLBACK");
    const remaining = await client.query(
      "select to_regnamespace($1) as schema",
      [schema],
    );
    assert.equal(
      remaining.rows[0].schema,
      null,
      "Transaction leaves no schema",
    );
    await client.end();
  }
  console.log(
    "PASS PostgreSQL isolated-schema migration up/down/reapply: original policy grants and published quote revision preserved across payment/quote evolution; transaction rolled back without persistent schema or public-table changes.",
  );
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
