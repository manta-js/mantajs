import { Migration } from "@medusajs/framework/mikro-orm/migrations";
export class Migration20261028170000 extends Migration {
  async up(): Promise<void> {
    this.addSql(
      `DROP TRIGGER consignment_line_guard ON consignment_request_line;`,
    );
    this
      .addSql(`CREATE OR REPLACE FUNCTION consignment_guard_line() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE parent_id text;
    BEGIN
      parent_id := CASE WHEN TG_OP='DELETE' THEN OLD.request_id ELSE NEW.request_id END;
      IF EXISTS (SELECT 1 FROM consignment_request WHERE id=parent_id AND decision_at IS NOT NULL) OR
         (TG_OP='UPDATE' AND EXISTS (SELECT 1 FROM consignment_request WHERE id=OLD.request_id AND decision_at IS NOT NULL)) THEN
        RAISE EXCEPTION 'Decided request lines are immutable';
      END IF;
      IF TG_OP='DELETE' THEN RETURN OLD; END IF;
      RETURN NEW;
    END $$;`);
    this.addSql(
      `CREATE TRIGGER consignment_line_guard BEFORE INSERT OR UPDATE OR DELETE ON consignment_request_line FOR EACH ROW EXECUTE FUNCTION consignment_guard_line();`,
    );
  }
  async down(): Promise<void> {
    this.addSql(
      `DROP TRIGGER consignment_line_guard ON consignment_request_line; CREATE TRIGGER consignment_line_guard BEFORE UPDATE ON consignment_request_line FOR EACH ROW EXECUTE FUNCTION consignment_guard_line();`,
    );
  }
}
