import { Migration } from "@medusajs/framework/mikro-orm/migrations";
import { Migration20261211120000 } from "./Migration20261211120000";

/** Restore a skipped initial ledger before 11130000. Never infer ownership from
 * the ambiguous historical migration name or replace an existing journal. */
export class Migration20261211120001CompanyCreditRepair extends Migration {
  override isTransactional(): boolean { return true; }
  override async up(): Promise<void> {
    const original: string[] = [];
    await Migration20261211120000.prototype.up.call({ addSql: (sql: string) => original.push(sql) } as unknown as Migration20261211120000);
    const execute = original.map((sql, index) => {
      const quote = `$credit_original_${index}$`;
      if (sql.includes(quote)) throw Error("Unexpected credit migration SQL delimiter");
      return `execute ${quote}${sql}${quote};`;
    }).join("\n");
    this.addSql(`do $company_credit_repair$
    declare present integer;
    begin
      select count(*) into present from (values ('company_credit_account'),('company_credit_transaction'),('company_credit_ledger_receipt')) required(name) where to_regclass(required.name) is not null;
      if present=0 then
        if to_regclass('company_credit_setting') is not null or to_regclass('company_credit_checkout') is not null then raise exception 'Company credit repair refused: orphaned follow-up ledger schema; export and reconcile before retrying'; end if;
        ${execute}
        present:=3;
      end if;
      if present<>3 then raise exception 'Company credit repair refused: partial ledger schema; export and reconcile before retrying'; end if;
      if exists (
        select 1 from (values
          ('company_credit_account','id','text',true),('company_credit_account','company_id','text',true),('company_credit_account','currency_code','text',true),('company_credit_account','balance','numeric',true),('company_credit_account','metadata','jsonb',false),('company_credit_account','raw_balance','jsonb',true),
          ('company_credit_transaction','id','text',true),('company_credit_transaction','type','text',true),('company_credit_transaction','amount','numeric',true),('company_credit_transaction','description','text',false),('company_credit_transaction','reference_id','text',false),('company_credit_transaction','reference_type','text',false),('company_credit_transaction','hold_id','text',false),('company_credit_transaction','created_by','text',false),('company_credit_transaction','account_id','text',true),('company_credit_transaction','raw_amount','jsonb',true),
          ('company_credit_ledger_receipt','id','text',true),('company_credit_ledger_receipt','account_id','text',true),('company_credit_ledger_receipt','request_hash','text',true),('company_credit_ledger_receipt','transaction_ids','_text',true),('company_credit_ledger_receipt','compensated_at','timestamptz',false),
          ('company_credit_account','created_at','timestamptz',true),('company_credit_account','updated_at','timestamptz',true),('company_credit_account','deleted_at','timestamptz',false),
          ('company_credit_transaction','created_at','timestamptz',true),('company_credit_transaction','updated_at','timestamptz',true),('company_credit_transaction','deleted_at','timestamptz',false),
          ('company_credit_ledger_receipt','created_at','timestamptz',true),('company_credit_ledger_receipt','updated_at','timestamptz',true),('company_credit_ledger_receipt','deleted_at','timestamptz',false)
        ) required(tbl,col,typ,not_null)
        left join pg_attribute a on a.attrelid=to_regclass(required.tbl) and a.attname=required.col and not a.attisdropped
        left join pg_type t on t.oid=a.atttypid
        where a.attname is null or t.typname<>required.typ or a.attnotnull<>required.not_null
      ) then raise exception 'Company credit repair refused: invalid ledger columns; export and reconcile before retrying'; end if;
      if exists (
        select 1 from (values ('company_credit_account','company_credit_account_pkey','p'),('company_credit_transaction','company_credit_transaction_pkey','p'),('company_credit_ledger_receipt','company_credit_ledger_receipt_pkey','p'),('company_credit_transaction','company_credit_transaction_account_id_foreign','f'),('company_credit_transaction','company_credit_transaction_type_check','c')) required(tbl,name,kind)
        left join pg_constraint c on c.conrelid=to_regclass(required.tbl) and c.conname=required.name and c.contype::text=required.kind
        where c.oid is null or not c.convalidated
      ) then raise exception 'Company credit repair refused: invalid ledger constraints; export and reconcile before retrying'; end if;
      if exists (
        select 1 from (values ('company_credit_account','IDX_company_credit_account_company_id_currency_code_unique',true),('company_credit_account','IDX_company_credit_account_company_id',false),('company_credit_account','IDX_company_credit_account_deleted_at',false),('company_credit_transaction','IDX_company_credit_transaction_account_id',false),('company_credit_transaction','IDX_company_credit_transaction_hold_id',false),('company_credit_transaction','IDX_company_credit_transaction_reference_type_reference_id',false),('company_credit_transaction','IDX_company_credit_transaction_deleted_at',false),('company_credit_ledger_receipt','IDX_company_credit_ledger_receipt_deleted_at',false)) required(tbl,name,is_unique)
        left join pg_class idx on idx.relname=required.name and idx.relnamespace=(select relnamespace from pg_class where oid=to_regclass(required.tbl))
        left join pg_index i on i.indexrelid=idx.oid and i.indrelid=to_regclass(required.tbl)
        where i.indexrelid is null or not i.indisvalid or i.indisunique<>required.is_unique
      ) then raise exception 'Company credit repair refused: invalid ledger indexes; export and reconcile before retrying'; end if;
      if exists (
        select 1 from (values ('company_credit_account'),('company_credit_transaction'),('company_credit_ledger_receipt')) required(tbl)
        where not exists (select 1 from pg_constraint c where c.conrelid=to_regclass(required.tbl) and c.contype='p'
          and c.conkey=array[(select attnum from pg_attribute where attrelid=to_regclass(required.tbl) and attname='id')]::smallint[])
      ) then raise exception 'Company credit repair refused: invalid ledger primary key'; end if;
      if not exists (select 1 from pg_constraint c where c.conrelid=to_regclass('company_credit_transaction')
        and c.contype='f' and c.confrelid=to_regclass('company_credit_account') and c.convalidated
        and c.conkey=array[(select attnum from pg_attribute where attrelid=to_regclass('company_credit_transaction') and attname='account_id')]::smallint[]
        and c.confkey=array[(select attnum from pg_attribute where attrelid=to_regclass('company_credit_account') and attname='id')]::smallint[]
        and c.confupdtype='c' and c.confdeltype='a'
      ) then raise exception 'Company credit repair refused: invalid ledger account foreign key'; end if;
      if not exists (select 1 from pg_index i join pg_class idx on idx.oid=i.indexrelid
        where i.indrelid=to_regclass('company_credit_account') and idx.relname='IDX_company_credit_account_company_id_currency_code_unique'
          and i.indisvalid and i.indisunique and i.indnkeyatts=2 and i.indnatts=2
          and i.indkey[0]=(select attnum from pg_attribute where attrelid=i.indrelid and attname='company_id')
          and i.indkey[1]=(select attnum from pg_attribute where attrelid=i.indrelid and attname='currency_code')
          and regexp_replace(lower(pg_get_expr(i.indpred,i.indrelid)),'[[:space:]()]','','g')='deleted_atisnull'
      ) then raise exception 'Company credit repair refused: invalid active account uniqueness'; end if;
      -- Existing complete ledger is authoritative. No row, balance, timestamp,
      -- sequence or journal metadata is rewritten by this forward repair.
    end $company_credit_repair$;`);
  }
  override async down(): Promise<void> {
    // The historical original owns its guarded down. Never drop financial
    // history from a repair or reopen the irreversible Core credential cutoff.
  }
}
