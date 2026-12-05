import { Migration20261028180000 } from "./Migration20261028180000";
// Historical Migration20261028180000 collides with Consignment in the shared mikro_orm_migrations ledger.
// When Consignment runs first, Bank Transfer is reported up-to-date without its tables.
// Keep both histories intact and replay the idempotent, additive Bank Transfer setup under a distinct name.
export class Migration20261028180002BankTransfer extends Migration20261028180000 {
  override async down(): Promise<void> {}
}
