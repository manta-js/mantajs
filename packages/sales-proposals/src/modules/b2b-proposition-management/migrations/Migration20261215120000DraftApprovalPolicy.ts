import { Migration } from "@medusajs/framework/mikro-orm/migrations";

/** Nullable means legacy: never rewrite historical receipts or authority hashes. */
export class Migration20261215120000DraftApprovalPolicy extends Migration {
  override async up(): Promise<void> {
    this.addSql(`alter table if exists "b2b_proposition_placement_attempt" add column if not exists "approval_provider_ids" jsonb null;`);
  }
  override async down(): Promise<void> {
    this.addSql(`alter table if exists "b2b_proposition_placement_attempt" drop column if exists "approval_provider_ids";`);
  }
}
