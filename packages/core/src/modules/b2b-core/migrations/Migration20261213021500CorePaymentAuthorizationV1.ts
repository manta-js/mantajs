import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261213021500CorePaymentAuthorizationV1 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`create table b2b_checkout_attempt (
      id text primary key, cart_id text not null, company_id text not null,
      actor_customer_id text not null, buyer_id text not null, placement_id text not null,
      idempotency_key text not null, preparation_token text not null, payment_collection_id text null, provider_id text null,
      payment_session_id text null,
      state text not null check (state in ('preparing','prepared','provider_pending','session_bound','reconciliation_required','completing','committed','canceled')),
      snapshot jsonb not null, snapshot_fingerprint text not null, authority_fingerprint text not null,
      receipts jsonb not null, order_id text null, provider_attempted_at timestamptz null,
      error text null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), deleted_at timestamptz null
    );`);
    this.addSql(`create index if not exists "IDX_b2b_checkout_attempt_deleted_at" on b2b_checkout_attempt(deleted_at) where deleted_at is null;`);
    this.addSql(`create unique index if not exists "IDX_b2b_checkout_attempt_key" on b2b_checkout_attempt(idempotency_key) where deleted_at is null;`);
    this.addSql(`create unique index if not exists "IDX_b2b_checkout_attempt_active_cart" on b2b_checkout_attempt(cart_id) where deleted_at is null and state not in ('canceled','committed');`);
    this.addSql(`create unique index if not exists "IDX_b2b_checkout_attempt_session" on b2b_checkout_attempt(payment_session_id) where deleted_at is null and payment_session_id is not null;`);
    this.addSql(`create index if not exists "IDX_b2b_checkout_attempt_company" on b2b_checkout_attempt(company_id) where deleted_at is null;`);
  }
  override async down(): Promise<void> {
    this.addSql(`do $$ begin if exists(select 1 from b2b_checkout_attempt) then raise exception 'Reconcile and export payment authorizations before rollback'; end if; end $$;`);
    this.addSql(`drop table if exists b2b_checkout_attempt;`);
  }
}
