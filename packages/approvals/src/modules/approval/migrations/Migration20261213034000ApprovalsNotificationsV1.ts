import {Migration} from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261213034000ApprovalsNotificationsV1 extends Migration {
 async up():Promise<void>{
  this.addSql(`alter table approval_outbox drop constraint if exists approval_outbox_status_check;`);
  this.addSql(`alter table approval_outbox add constraint approval_outbox_status_check check(status in ('pending','processing','failed','sent'));`);
  this.addSql(`alter table approval_outbox add column if not exists attempts integer not null default 0,add column if not exists total_attempts integer not null default 0,add column if not exists claim_token text null,add column if not exists lease_expires_at timestamptz null,add column if not exists last_attempt_at timestamptz null,add column if not exists next_attempt_at timestamptz not null default now(),add column if not exists last_error text null;`);
  this.addSql(`create index if not exists approval_outbox_retry_idx on approval_outbox(status,next_attempt_at) where deleted_at is null;`);
 }
 async down():Promise<void>{throw new Error("Notification retry history requires explicit archival before downgrade");}
}
