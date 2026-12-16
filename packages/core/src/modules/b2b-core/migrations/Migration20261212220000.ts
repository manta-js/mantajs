import { Migration } from "@medusajs/framework/mikro-orm/migrations";
import { MedusaError } from "@medusajs/framework/utils";
export class Migration20261212220000 extends Migration {
 async up(): Promise<void> {
  this.addSql(`alter table "b2b_buyer" add column if not exists "role" text not null default 'member';`);
  this.addSql(`alter table "b2b_buyer" add constraint "b2b_buyer_role_check" check ("role" in ('admin','member'));`);
  this.addSql(`alter table "b2b_company_invitation" add column if not exists "role" text not null default 'member';`);
  this.addSql(`alter table "b2b_company_invitation" add constraint "b2b_company_invitation_role_check" check ("role" in ('admin','member'));`);
 }
 async down(): Promise<void> {
  // Dropping role restrictions would turn Member into unrestricted legacy access.
  throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Company role rollback requires explicit membership reconciliation");
 }
}
