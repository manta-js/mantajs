import { randomUUID } from "node:crypto";
import {
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import type { Context } from "@medusajs/framework/types";
import {
  SalesAssignment,
  SalesFact,
  SalesAudit,
} from "./models/entities";
import {
  PORTFOLIO_LOCK,
  anyRepresentativePredicate,
  groupPredicate,
  orderPredicate,
  anyOrderRepresentativePredicate,
  portfolioPredicate,
  normalizeFact,
  orderValidationAction,
  type CommercialFactInput,
  type Representative,
} from "../../portfolio";

type Ctx = Context & { manager?: any; transactionManager?: any };
const uid = (prefix: string) => `${prefix}_${randomUUID().replaceAll("-", "")}`;
const fail = (message: string) => {
  throw new MedusaError(MedusaError.Types.CONFLICT, message);
};
const missing = (message: string) => {
  throw new MedusaError(MedusaError.Types.NOT_FOUND, message);
};
const rows = async (context: Ctx, sql: string, params: unknown[] = []) => {
  const result = await (context.transactionManager ?? context.manager).execute(
    sql,
    params,
  );
  return Array.isArray(result) ? result : (result.rows ?? []);
};
const lock = async (context: Ctx) => {
  await rows(context, "select pg_advisory_xact_lock(hashtextextended(?,0))", [
    PORTFOLIO_LOCK,
  ]);
};
const audit = async (
  context: Ctx,
  actorId: string,
  action: string,
  subjectType: string,
  subjectId: string,
  payload: unknown,
) => {
  await rows(
    context,
    "insert into sales_audit(id,actor_id,action,subject_type,subject_id,payload) values (?,?,?,?,?,?::jsonb)",
    [
      uid("saudit"),
      actorId,
      action,
      subjectType,
      subjectId,
      JSON.stringify(payload),
    ],
  );
};

/** Optional internal sales responsibility; never a visibility policy. */
export default class SalesRepresentativeService extends MedusaService({SalesAssignment, SalesFact, SalesAudit}) {
  readonly portfolioQuery = Object.freeze({portfolioPredicate,anyRepresentativePredicate,groupPredicate,orderPredicate,anyOrderRepresentativePredicate});
  /** V1 uses native users, without a commercial access profile. */
  async getProfile(_userId: string): Promise<null> { return null; }

  @InjectManager()
  async effectiveRepresentatives(companyIds: string[], @MedusaContext() context: Ctx = {}) {
    const result: Record<string,Representative[]> = {};
    for (const id of companyIds) result[id] = [];
    if (!companyIds.length) return result;
    const assigned = await rows(context, `select sa.company_id,su.id user_id,su.first_name,su.last_name from sales_assignment sa join "user" su on su.id=sa.user_id and su.deleted_at is null where sa.deleted_at is null and sa.company_id in (${companyIds.map(()=>"?").join(",")}) order by sa.company_id`,companyIds);
    for (const row of assigned) result[row.company_id].push({user_id:row.user_id,first_name:row.first_name ?? null,last_name:row.last_name ?? null,name:[row.first_name,row.last_name].filter(Boolean).join(" ") || "Unnamed user",origins:[{type:"direct"}]});
    return result;
  }

  @InjectManager()
  async listRepresentatives(limit = 50, offset = 0, q = "", @MedusaContext() context: Ctx = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0 || q.length > 200)
      throw new MedusaError(MedusaError.Types.INVALID_DATA,"Invalid representative pagination");
    const search = q.trim() ? " and concat_ws(' ',u.first_name,u.last_name,u.email,u.id) ilike ?" : "";
    const bindings = q.trim() ? [`%${q.trim()}%`] : [];
    const list = await rows(context, `select u.id user_id,u.first_name,u.last_name from "user" u where u.deleted_at is null${search} order by u.first_name,u.last_name,u.id limit ? offset ?`,[...bindings,limit,offset]);
    const [count] = await rows(context, `select count(*)::int count from "user" u where u.deleted_at is null${search}`,bindings);
    return {sales_representatives:list.map((row: {user_id: string; first_name: string | null; last_name: string | null})=>({...row,id:row.user_id,name:[row.first_name,row.last_name].filter(Boolean).join(" ") || "Unnamed user"})),count:count.count,limit,offset};
  }

  @InjectManager()
  @InjectTransactionManager()
  async setCompanyRepresentative(companyId: string,userId: string | null,actorId: string,@MedusaContext() context: Ctx = {}) {
    for (const value of [companyId, actorId, ...(userId === null ? [] : [userId])]) {
      if (typeof value !== "string" || !value.trim() || value.length > 300)
        throw new MedusaError(MedusaError.Types.INVALID_DATA,"Invalid representative assignment");
    }
    await lock(context);
    if (userId && !(await rows(context,'select id from "user" where id=? and deleted_at is null for share',[userId])).length)
      missing("Native Admin user not found");
    const [previous] = await rows(context,"select user_id from sales_assignment where company_id=? and deleted_at is null",[companyId]);
    if ((previous?.user_id ?? null) === userId) return (await this.effectiveRepresentatives([companyId],context))[companyId][0] ?? null;
    await rows(context,"update sales_assignment set deleted_at=now(),updated_at=now() where company_id=? and deleted_at is null",[companyId]);
    if (userId) await rows(context,"insert into sales_assignment(id,user_id,company_id) values(?,?,?)",[uid("sassign"),userId,companyId]);
    await audit(context,actorId,"company.representative.updated","company",companyId,{previous_user_id:previous?.user_id ?? null,user_id:userId});
    return (await this.effectiveRepresentatives([companyId],context))[companyId][0] ?? null;
  }
  @InjectManager()
  async getFactByKey(dedupeKey: string, @MedusaContext() context: Ctx = {}) {
    return (
      (
        await rows(
          context,
          "select * from sales_fact where dedupe_key=? and deleted_at is null",
          [dedupeKey],
        )
      )[0] ?? null
    );
  }

  /** replaceUncommitted is a privileged assertion: caller holds the native draft lease and proved it is still a draft. */
  @InjectManager()
  @InjectTransactionManager()
  async prepareOrderValidation(
    input: Omit<CommercialFactInput, "representatives"> & {
      representatives?: Representative[];
    },
    validationId: string,
    replaceUncommitted: boolean,
    @MedusaContext() context: Ctx = {},
  ) {
    if (input.name !== "order.placed" || input.subject_type !== "order")
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Order validation requires an order.placed fact",
      );
    await lock(context);
    const previous = await this.getFactByKey(input.dedupe_key, context);
    if (
      previous &&
      (previous.company_id !== input.company_id ||
        previous.name !== input.name ||
        previous.subject_type !== input.subject_type ||
        previous.subject_id !== input.subject_id)
    )
      fail("Order validation key reused for another resource");
    const action = orderValidationAction(
      previous,
      validationId,
      replaceUncommitted,
    );
    if (action === "keep") return previous;
    if (action === "replace") {
      await rows(
        context,
        "update sales_fact set deleted_at=now(),updated_at=now() where id=? and state='prepared' and deleted_at is null",
        [previous.id],
      );
      await audit(
        context,
        input.actor_id ?? "system",
        "order.preparation.replaced",
        "order",
        input.subject_id,
        {
          previous_fact_id: previous.id,
          previous_validation_id: previous.payload?.validation_id ?? null,
          validation_id: validationId,
        },
      );
    }
    return this.storeFact(
      { ...input, payload: { ...input.payload, validation_id: validationId } },
      "prepared",
      context,
    );
  }

  @InjectManager()
  @InjectTransactionManager()
  async captureFact(
    input: Omit<CommercialFactInput, "representatives"> & {
      representatives?: Representative[];
    },
    @MedusaContext() context: Ctx = {},
  ) {
    return this.storeFact(input, "committed", context);
  }

  @InjectManager()
  @InjectTransactionManager()
  async prepareFact(
    input: Omit<CommercialFactInput, "representatives"> & {
      representatives?: Representative[];
    },
    @MedusaContext() context: Ctx = {},
  ) {
    return this.storeFact(input, "prepared", context);
  }

  private async storeFact(
    input: Omit<CommercialFactInput, "representatives"> & {
      representatives?: Representative[];
    },
    state: "prepared" | "committed",
    context: Ctx,
  ) {
    await lock(context);
    const old = (
      await rows(
        context,
        "select * from sales_fact where dedupe_key=? and deleted_at is null",
        [input.dedupe_key],
      )
    )[0];
    if (old) {
      if (old.company_id !== input.company_id || old.name !== input.name || old.subject_type !== input.subject_type || old.subject_id !== input.subject_id)
        fail("Commercial fact key reused for another fact");
      return old;
    }
    const representatives =
      input.representatives ??
      (await this.effectiveRepresentatives([input.company_id], context))[
        input.company_id
      ];
    const fact = normalizeFact({ ...input, representatives });
    const id = uid("sfact");
    await rows(
      context,
      `insert into sales_fact(id,name,company_id,subject_type,subject_id,dedupe_key,occurred_at,representatives,responsible_user_id,actor_id,actor_type,source_type,source_id,currency_code,amount,payload,state,committed_at) values(?,?,?,?,?,?,?,?::jsonb,?,?,?,?,?,?,?,?::jsonb,?,?)`,
      [
        id,
        fact.name,
        fact.company_id,
        fact.subject_type,
        fact.subject_id,
        fact.dedupe_key,
        fact.occurred_at,
        JSON.stringify(fact.representatives),
        fact.responsible_user_id,
        fact.actor_id,
        fact.actor_type,
        fact.source_type,
        fact.source_id,
        fact.currency_code,
        fact.amount,
        JSON.stringify(fact.payload),
        state,
        state === "committed" ? new Date() : null,
      ],
    );
    return (
      await rows(context, "select * from sales_fact where id=?", [id])
    )[0];
  }

  @InjectManager()
  @InjectTransactionManager()
  async commitFact(
    dedupeKey: string,
    resourceId?: string,
    @MedusaContext() context: Ctx = {},
  ) {
    await lock(context);
    const fact = (
      await rows(
        context,
        "select * from sales_fact where dedupe_key=? and deleted_at is null for update",
        [dedupeKey],
      )
    )[0];
    if (!fact) missing("Prepared commercial fact not found");
    if (fact.state === "committed") {
      if (resourceId && fact.subject_id !== resourceId)
        fail("Commercial fact already committed to another resource");
      return fact;
    }
    return (
      await rows(
        context,
        "update sales_fact set subject_id=?,state='committed',committed_at=now(),updated_at=now() where id=? returning *",
        [resourceId ?? fact.subject_id, fact.id],
      )
    )[0];
  }

  @InjectManager()
  async factsForResources(
    subjectType: string,
    resourceIds: string[],
    @MedusaContext() context: Ctx = {},
  ) {
    if (!resourceIds.length) return {};
    const facts = await rows(
      context,
      `select * from sales_fact where subject_type=? and subject_id in (${resourceIds.map(() => "?").join(",")}) and state='committed' and deleted_at is null order by occurred_at,id`,
      [subjectType, ...resourceIds],
    );
    const result: Record<string, any[]> = {};
    for (const fact of facts) (result[fact.subject_id] ??= []).push(fact);
    return result;
  }

}
