import { Migration } from "@medusajs/framework/mikro-orm/migrations";
// Internal invariants supplement the generated DML migration. No external-module FKs.
export class Migration20261028165100 extends Migration {
  async up(): Promise<void> {
    this.addSql(
      `ALTER TABLE consignment_request_line ADD CONSTRAINT consignment_positive_quantity CHECK (quantity > 0), ADD CONSTRAINT consignment_line_position CHECK (position >= 0);`,
    );
    this
      .addSql(`ALTER TABLE consignment_request ADD CONSTRAINT consignment_decision_facts CHECK (
      (status NOT IN ('approved','rejected') OR (decision_actor_id IS NOT NULL AND decision_at IS NOT NULL)) AND
      (status <> 'approved' OR approval_snapshot IS NOT NULL) AND
      (status <> 'rejected' OR length(trim(rejection_reason)) > 0 AND rejection_reason IS NOT NULL) AND
      (status <> 'cancelled' OR cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL));`);
    this
      .addSql(`CREATE FUNCTION consignment_guard_request() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.company_id IS DISTINCT FROM OLD.company_id OR NEW.stock_location_id IS DISTINCT FROM OLD.stock_location_id OR NEW.creator_id IS DISTINCT FROM OLD.creator_id OR NEW.operation_key IS DISTINCT FROM OLD.operation_key OR NEW.fingerprint IS DISTINCT FROM OLD.fingerprint THEN
        RAISE EXCEPTION 'Request origin is immutable';
      END IF;
      IF OLD.decision_at IS NOT NULL AND (NEW.decision_at IS DISTINCT FROM OLD.decision_at OR NEW.decision_actor_id IS DISTINCT FROM OLD.decision_actor_id OR NEW.approval_snapshot IS DISTINCT FROM OLD.approval_snapshot OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason) THEN
        RAISE EXCEPTION 'Decision evidence is immutable';
      END IF;
      IF OLD.status <> NEW.status AND NOT (
        (OLD.status='draft' AND NEW.status IN ('submitted','cancelled')) OR
        (OLD.status='submitted' AND NEW.status IN ('approved','rejected','cancelled')) OR
        (OLD.status='approved' AND NEW.status='cancelled')) THEN RAISE EXCEPTION 'Invalid request transition'; END IF;
      RETURN NEW;
    END $$;`);
    this.addSql(
      `CREATE TRIGGER consignment_request_guard BEFORE UPDATE ON consignment_request FOR EACH ROW EXECUTE FUNCTION consignment_guard_request();`,
    );
    this
      .addSql(`CREATE FUNCTION consignment_guard_line() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM consignment_request WHERE id=OLD.request_id AND decision_at IS NOT NULL) THEN
        RAISE EXCEPTION 'Decided request lines are immutable';
      END IF;
      RETURN NEW;
    END $$;`);
    this.addSql(
      `CREATE TRIGGER consignment_line_guard BEFORE UPDATE ON consignment_request_line FOR EACH ROW EXECUTE FUNCTION consignment_guard_line();`,
    );
  }
  async down(): Promise<void> {
    this.addSql(
      `DROP TRIGGER IF EXISTS consignment_line_guard ON consignment_request_line; DROP FUNCTION IF EXISTS consignment_guard_line(); DROP TRIGGER IF EXISTS consignment_request_guard ON consignment_request; DROP FUNCTION IF EXISTS consignment_guard_request(); ALTER TABLE consignment_request DROP CONSTRAINT IF EXISTS consignment_decision_facts; ALTER TABLE consignment_request_line DROP CONSTRAINT IF EXISTS consignment_positive_quantity, DROP CONSTRAINT IF EXISTS consignment_line_position;`,
    );
  }
}
