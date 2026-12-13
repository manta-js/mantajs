import {Migration} from "@medusajs/framework/mikro-orm/migrations";
/** Additive identity only: frozen snapshots, hashes and historical receipt JSON stay intact. */
export class Migration20261213052000ApprovalsResourcesV1 extends Migration {
 override async up():Promise<void>{
  for(const table of ["approval","approval_status"]){
   this.addSql(`alter table "${table}" add column if not exists resource_type text not null default 'cart',add column if not exists resource_id text;`);
   this.addSql(`update "${table}" set resource_id=cart_id where resource_id is null;`);
   this.addSql(`alter table "${table}" alter column resource_id set not null,alter column cart_id drop not null;`);
   this.addSql(`alter table "${table}" add constraint "${table}_resource_identity_check" check((resource_type='cart' and cart_id is not null and resource_id=cart_id) or (resource_type='draft_order' and cart_id is null));`);
  }
  this.addSql(`alter table approval_outbox add column if not exists resource_reference jsonb null,add column if not exists resource_revision integer null,add column if not exists proposition_id text null,add column if not exists acceptance_id text null;`);
  this.addSql(`update approval_outbox o set resource_reference=jsonb_build_object('type',a.resource_type,'id',a.resource_id) from approval a where o.approval_id=a.id and o.resource_reference is null;`);
  this.addSql(`create unique index if not exists approval_status_resource on approval_status(resource_type,resource_id) where deleted_at is null;`);
  this.addSql(`create unique index if not exists approval_resource_active on approval(company_id,resource_type,resource_id) where status in ('pending','approved') and consumed_order_id is null and deleted_at is null;`);
  this.addSql(`create index if not exists approval_reservation_resource on approval_reservation((coalesce(data->'resource_reference'->>'type','cart')),(coalesce(data->'resource_reference'->>'id',data->>'cart_id'))) where deleted_at is null;`);
 }
 override async down():Promise<void>{throw new Error("Preserve Approval resource history; explicit export/migration required before downgrade");}
}
