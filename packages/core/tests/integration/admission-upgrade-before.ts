import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";

/** Phase 1: run with the existing historical R3 archive and native migrations
 * through 090000 only, before installing/migrating the new Core candidate.
 * Fixture state contains credentials: keep it private, outside exported evidence. */
export default async function ({ container }: any) {
  assert(readFileSync("/proc/self/cgroup", "utf8").includes("factory-jobs.slice"));
  assert.equal(process.env.MANTA_ADMISSION_UPGRADE_TEST, "1");
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, "127.0.0.1"); assert.equal(url.pathname, "/medusa_admission_upgrade_test");
  const stateFile = process.env.ADMISSION_UPGRADE_STATE; assert(stateFile);
  const db = container.resolve(ContainerRegistrationKeys.PG_CONNECTION);
  assert.equal((await db.raw("select current_database() as name")).rows[0].name, "medusa_admission_upgrade_test");
  const columns = (await db.raw("select table_name, column_name from information_schema.columns where table_schema='public' and table_name in ('b2b_buyer','b2b_company_invitation')")).rows;
  assert(columns.some((row: any) => row.table_name === "b2b_company_invitation" && row.column_name === "token_hash"));
  assert(!columns.some((row: any) => row.table_name === "b2b_buyer" && row.column_name === "revoked_at"), "Seed must run against the real legacy schema before migration 160000");
  assert(!columns.some((row: any) => row.table_name === "b2b_company_invitation" && row.column_name === "token_issued_at"));
  const svc = container.resolve("b2b_core"), customers = container.resolve(Modules.CUSTOMER);
  const key = randomUUID();
  const company = await svc.createCompanyWithBilling({ name: `Upgrade ${key}`, slug: `upgrade-${key}`, currency_code: "eur" });
  const [revoked, active, inactiveWithoutInvitation] = await customers.createCustomers([
    { email: `revoked-upgrade-${key}@example.test` }, { email: `active-upgrade-${key}@example.test` }, { email: `noinvite-upgrade-${key}@example.test` },
  ]);
  const actor = { actor: { type: "user", id: "synthetic-global-user" }, origin: "admin" };
  const revokedBuyer = await svc.grantBuyer(company.id, revoked.id, actor);
  const activeBuyer = await svc.grantBuyer(company.id, active.id, actor);
  const noInvitationBuyer = await svc.grantBuyer(company.id, inactiveWithoutInvitation.id, actor);
  const revokedInvitation = await svc.issueCompanyInvitation(company.id, revoked.email, "synthetic-global-user", 168);
  const activeInvitation = await svc.issueCompanyInvitation(company.id, active.email, "synthetic-global-user", 168);
  await svc.revokeBuyer(company.id, revoked.id, actor);
  await svc.revokeBuyer(company.id, inactiveWithoutInvitation.id, actor);
  // Deliberately unreliable historical import timestamps: using updated_at as
  // the migration cutoff would leave the newer pending token authorized.
  await db.raw("update b2b_buyer set updated_at = ? where id in (?, ?)", [new Date("2001-01-01T00:00:00Z"), revokedBuyer.id, noInvitationBuyer.id]);
  const rows = (await db.raw("select id, active from b2b_buyer where id in (?, ?, ?)", [revokedBuyer.id, activeBuyer.id, noInvitationBuyer.id])).rows;
  assert.equal(rows.find((row: any) => row.id === revokedBuyer.id).active, false);
  assert.equal(rows.find((row: any) => row.id === activeBuyer.id).active, true);
  const cutoffLowerBound = (await db.raw("select clock_timestamp() as time")).rows[0].time;
  writeFileSync(stateFile, JSON.stringify({ schema_version: 1, company_id: company.id, revoked_customer_id: revoked.id, active_customer_id: active.id, revoked_buyer_id: revokedBuyer.id, active_buyer_id: activeBuyer.id, no_invitation_buyer_id: noInvitationBuyer.id, revoked_invitation_id: revokedInvitation.invitation.id, active_invitation_id: activeInvitation.invitation.id, revoked_token: revokedInvitation.token, active_token: activeInvitation.token, cutoff_lower_bound: cutoffLowerBound }, null, 2), { mode: 0o600, flag: "wx" });
  if (process.env.ADMISSION_UPGRADE_BEFORE_RECEIPT) writeFileSync(process.env.ADMISSION_UPGRADE_BEFORE_RECEIPT, JSON.stringify({ status: "seeded", checks: ["real_legacy_schema_without_cutoff_or_token_issue_time", "inactive_buyer_has_pending_pre_upgrade_token", "active_buyer_control_and_inactive_without_invitation_seeded", "updated_at_is_intentionally_unreliable"], scope: "Native legacy Core/Customer/PostgreSQL. Private state retained separately; no token in this receipt." }, null, 2));
}
