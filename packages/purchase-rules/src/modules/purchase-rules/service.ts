import type { Context } from "@medusajs/framework/types";
import {
  InjectManager,
  MedusaContext,
  MedusaService,
} from "@medusajs/framework/utils";
import { PurchaseRulesSettings } from "./models/settings";
import { PurchaseRuleVersion } from "./models/rule-version";
import { PurchaseMinimumVersion } from "./models/policy-version";
export type RuleReadFilter = {
  kind?: "quantity" | "amount";
  product_ids?: string[];
  currency_code?: string;
};
/** Generated CRUD is privileged infrastructure. Use audited public writes. */
export default class PurchaseRulesService extends MedusaService({
  PurchaseMinimumVersion,
  PurchaseRuleVersion,
  PurchaseRulesSettings,
}) {
  /** One PostgreSQL statement gives current heads under one snapshot, without
   * scanning unrelated products or paginating a moving append-only history. */
  @InjectManager()
  async listCurrentRules(
    filter: RuleReadFilter = {},
    @MedusaContext() context: Context = {},
  ) {
    const where = ['"deleted_at" is null'];
    const params: unknown[] = [];
    if (filter.kind) {
      where.push('"kind" = ?');
      params.push(filter.kind);
    }
    if (filter.product_ids) {
      if (!filter.product_ids.length) return [];
      where.push(
        `"product_id" in (${filter.product_ids.map(() => "?").join(",")})`,
      );
      params.push(...filter.product_ids);
    }
    if (filter.currency_code) {
      where.push('"currency_code" = ?');
      params.push(filter.currency_code);
    }
    const manager = (context.transactionManager ?? context.manager) as {
      execute(
        sql: string,
        params: unknown[],
      ): Promise<Array<Record<string, unknown>>>;
    };
    return manager.execute(
      `select distinct on ("rule_key") * from "purchase_rule_version" where ${where.join(" and ")} order by "rule_key", "version" desc`,
      params,
    );
  }
}
