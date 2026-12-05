import { randomUUID } from "node:crypto";
import {
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import type { Context } from "@medusajs/framework/types";
import type {
  NativeSalesReportInput,
  NativeSalesReportOrder,
} from "@mantajs/core/sales-report-orders";
import {
  SalesProfile,
  SalesAssignment,
  SalesGroupAssignment,
  SalesSetting,
  SalesFact,
  SalesAudit,
} from "./models/entities";
import {
  PORTFOLIO_LOCK,
  anyRepresentativePredicate,
  groupPredicate,
  portfolioPredicate,
  normalizeFact,
  orderValidationAction,
  reportFacts,
  type CommercialFactInput,
  type CommercialFact,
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
/** All writes exposed below are privileged server APIs; HTTP applies the current actor guard. */
export default class SalesRepresentativeService extends MedusaService({
  SalesProfile,
  SalesAssignment,
  SalesGroupAssignment,
  SalesSetting,
  SalesFact,
  SalesAudit,
}) {
  private nativeOrderReader?: (
    input: NativeSalesReportInput,
    context: Ctx,
  ) => Promise<NativeSalesReportOrder[]>;

  /** Install synchronously during module bootstrap; no database or retroactive capture. */
  registerNativeOrderReader(
    reader: (
      input: NativeSalesReportInput,
      context: Ctx,
    ) => Promise<NativeSalesReportOrder[]>,
  ): Promise<void> {
    if (typeof reader !== "function" || this.nativeOrderReader)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Native order reader must be registered exactly once",
      );
    this.nativeOrderReader = reader;
    return Promise.resolve();
  }
  /** Pure query builders are a value capability, never proxied service I/O methods. */
  readonly portfolioQuery = Object.freeze({
    portfolioPredicate,
    anyRepresentativePredicate,
    groupPredicate,
  });

  @InjectManager()
  async getProfile(userId: string, @MedusaContext() context: Ctx = {}) {
    return (
      (
        await rows(
          context,
          "select * from sales_profile where user_id=? and deleted_at is null",
          [userId],
        )
      )[0] ?? null
    );
  }

  @InjectManager()
  async getSettings(@MedusaContext() context: Ctx = {}) {
    return (
      (
        await rows(
          context,
          "select assignment_mode,version from sales_setting where id='default' and deleted_at is null",
        )
      )[0] ?? { assignment_mode: "multiple", version: 0 }
    );
  }

  @InjectManager()
  @InjectTransactionManager()
  async setProfile(
    input: { user_id: string; mode?: "open" | "restricted"; active?: boolean },
    actorId: string,
    @MedusaContext() context: Ctx = {},
  ) {
    await lock(context);
    const old = await this.getProfile(input.user_id, context);
    if (
      input.mode !== undefined &&
      !["open", "restricted"].includes(input.mode)
    )
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid mode");
    const mode = input.mode ?? old?.mode ?? "open";
    const active = input.active ?? old?.active ?? true;
    await rows(
      context,
      "insert into sales_profile(id,user_id,mode,active) values(?,?,?,?) on conflict(user_id) where deleted_at is null do update set mode=excluded.mode,active=excluded.active,updated_at=now()",
      [old?.id ?? uid("sprof"), input.user_id, mode, active],
    );
    await this.assertExclusive(context);
    await audit(context, actorId, "profile.updated", "user", input.user_id, {
      mode,
      active,
    });
    return this.getProfile(input.user_id, context);
  }

  @InjectManager()
  @InjectTransactionManager()
  async setSettings(
    assignmentMode: "multiple" | "single",
    actorId: string,
    expectedVersion?: number,
    @MedusaContext() context: Ctx = {},
  ) {
    if (!["single", "multiple"].includes(assignmentMode))
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Invalid assignment mode",
      );
    await lock(context);
    const old = await this.getSettings(context);
    if (expectedVersion !== undefined && old.version !== expectedVersion)
      fail("Settings changed. Reload and retry.");
    await rows(
      context,
      "insert into sales_setting(id,assignment_mode,version) values('default',?,1) on conflict(id) do update set assignment_mode=excluded.assignment_mode,version=sales_setting.version+1,updated_at=now()",
      [assignmentMode],
    );
    await this.assertExclusive(context);
    await audit(context, actorId, "settings.updated", "settings", "default", {
      assignment_mode: assignmentMode,
    });
    return this.getSettings(context);
  }

  @InjectManager()
  async assertSingle(@MedusaContext() context: Ctx = {}) {
    return this.assertExclusive(context);
  }

  @InjectManager()
  async assertExclusive(@MedusaContext() context: Ctx = {}) {
    const settings = await this.getSettings(context);
    if (settings.assignment_mode !== "single") return;
    const conflicts = await rows(
      context,
      `select assigned.company_id,array_agg(distinct assigned.user_id) user_ids from (select sa.company_id,sa.user_id from sales_assignment sa join sales_profile sp on sp.user_id=sa.user_id and sp.deleted_at is null and sp.active=true join "user" su on su.id=sp.user_id and su.deleted_at is null where sa.deleted_at is null union select gm.company_id,sga.user_id from sales_group_assignment sga join sales_profile sp on sp.user_id=sga.user_id and sp.deleted_at is null and sp.active=true join "user" su on su.id=sp.user_id and su.deleted_at is null join b2b_company_group_membership gm on gm.company_group_id=sga.company_group_id and gm.deleted_at is null join b2b_company_group cg on cg.id=gm.company_group_id and cg.deleted_at is null where sga.deleted_at is null) assigned join b2b_company c on c.id=assigned.company_id and c.deleted_at is null group by assigned.company_id having count(distinct assigned.user_id)>1 limit 100`,
    );
    if (conflicts.length)
      fail(
        `Exclusive portfolio conflict: ${conflicts.map((c: any) => c.company_id).join(", ")}`,
      );
  }

  /** Explicit restore of pre-upgrade informative links; no ownership is inferred. */
  @InjectManager()
  @InjectTransactionManager()
  async importLegacyAssignments(
    assignments: Array<{ company_id: string; user_id: string }>,
    actorId: string,
    @MedusaContext() context: Ctx = {},
  ) {
    if (!Array.isArray(assignments) || assignments.length > 10000)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Import requires at most 10000 backed-up associations",
      );
    const pairs = new Map<string, { company_id: string; user_id: string }>();
    for (const row of assignments) {
      if (
        !row ||
        typeof row.company_id !== "string" ||
        !row.company_id ||
        typeof row.user_id !== "string" ||
        !row.user_id
      )
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Every backed-up association needs company_id and user_id",
        );
      pairs.set(`${row.company_id}\u0000${row.user_id}`, row);
    }
    await lock(context);
    // Validate the entire source before writing a profile or association.
    for (const row of pairs.values()) {
      if (
        !(
          await rows(
            context,
            'select id from "user" where id=? and deleted_at is null',
            [row.user_id],
          )
        ).length
      )
        missing(`Native User not found: ${row.user_id}`);
      if (
        !(
          await rows(
            context,
            "select id from b2b_company where id=? and deleted_at is null",
            [row.company_id],
          )
        ).length
      )
        missing(`Company not found: ${row.company_id}`);
    }
    let profilesCreated = 0;
    for (const row of pairs.values()) {
      if (!(await this.getProfile(row.user_id, context))) {
        await this.setProfile(
          { user_id: row.user_id, mode: "open", active: true },
          actorId,
          context,
        );
        profilesCreated++;
      }
      await this.assignCompany(row.company_id, row.user_id, actorId, context);
    }
    await audit(
      context,
      actorId,
      "legacy.imported",
      "import",
      "backed-up-associations",
      { pairs: pairs.size, profiles_created: profilesCreated },
    );
    return { imported: pairs.size, profiles_created: profilesCreated };
  }

  @InjectManager()
  @InjectTransactionManager()
  async assignCompany(
    companyId: string,
    userId: string,
    actorId: string,
    @MedusaContext() context: Ctx = {},
  ) {
    return this.assign("company", companyId, userId, actorId, context);
  }
  @InjectManager()
  @InjectTransactionManager()
  async assignGroup(
    groupId: string,
    userId: string,
    actorId: string,
    @MedusaContext() context: Ctx = {},
  ) {
    return this.assign("group", groupId, userId, actorId, context);
  }
  private async assign(
    kind: "company" | "group",
    targetId: string,
    userId: string,
    actorId: string,
    context: Ctx,
  ) {
    await lock(context);
    const profile = await this.getProfile(userId, context);
    if (!profile?.active) fail("An active sales profile is required");
    const table =
        kind === "company" ? "sales_assignment" : "sales_group_assignment",
      column = kind === "company" ? "company_id" : "company_group_id",
      target = kind === "company" ? "b2b_company" : "b2b_company_group";
    if (
      !(
        await rows(
          context,
          `select id from ${target} where id=? and deleted_at is null`,
          [targetId],
        )
      ).length
    )
      missing(`${kind} not found`);
    const old = (
      await rows(
        context,
        `select * from ${table} where user_id=? and ${column}=? and deleted_at is null`,
        [userId, targetId],
      )
    )[0];
    if (old) return old;
    const id = uid(kind === "company" ? "sassign" : "sgassign");
    await rows(
      context,
      `insert into ${table}(id,user_id,${column}) values(?,?,?)`,
      [id, userId, targetId],
    );
    await this.assertExclusive(context);
    await audit(context, actorId, `${kind}.assigned`, kind, targetId, {
      user_id: userId,
    });
    return (await rows(context, `select * from ${table} where id=?`, [id]))[0];
  }
  @InjectManager()
  @InjectTransactionManager()
  async unassignCompany(
    companyId: string,
    userId: string,
    actorId: string,
    @MedusaContext() context: Ctx = {},
  ) {
    await this.unassign("company", companyId, userId, actorId, context);
  }
  @InjectManager()
  @InjectTransactionManager()
  async unassignGroup(
    groupId: string,
    userId: string,
    actorId: string,
    @MedusaContext() context: Ctx = {},
  ) {
    await this.unassign("group", groupId, userId, actorId, context);
  }
  private async unassign(
    kind: "company" | "group",
    targetId: string,
    userId: string,
    actorId: string,
    context: Ctx,
  ) {
    await lock(context);
    const table =
        kind === "company" ? "sales_assignment" : "sales_group_assignment",
      column = kind === "company" ? "company_id" : "company_group_id";
    const changed = await rows(
      context,
      `update ${table} set deleted_at=now(),updated_at=now() where user_id=? and ${column}=? and deleted_at is null returning id`,
      [userId, targetId],
    );
    if (changed.length)
      await audit(context, actorId, `${kind}.unassigned`, kind, targetId, {
        user_id: userId,
      });
  }

  @InjectManager()
  async effectiveRepresentatives(
    companyIds: string[],
    @MedusaContext() context: Ctx = {},
  ) {
    const result: Record<string, Representative[]> = {};
    for (const id of companyIds) result[id] = [];
    if (!companyIds.length) return result;
    const placeholders = companyIds.map(() => "?").join(",");
    const assigned = await rows(
      context,
      `select x.company_id,x.user_id,x.origin,x.group_id,g.name group_name,u.first_name,u.last_name from (select sa.company_id,sa.user_id,'direct' origin,null::text group_id from sales_assignment sa where sa.deleted_at is null and sa.company_id in (${placeholders}) union all select gm.company_id,sga.user_id,'group' origin,sga.company_group_id group_id from sales_group_assignment sga join b2b_company_group_membership gm on gm.company_group_id=sga.company_group_id and gm.deleted_at is null join b2b_company_group cg on cg.id=gm.company_group_id and cg.deleted_at is null where sga.deleted_at is null and gm.company_id in (${placeholders})) x join sales_profile sp on sp.user_id=x.user_id and sp.deleted_at is null and sp.active=true join "user" u on u.id=x.user_id and u.deleted_at is null join b2b_company c on c.id=x.company_id and c.deleted_at is null left join b2b_company_group g on g.id=x.group_id order by x.user_id,x.origin,x.group_id`,
      [...companyIds, ...companyIds],
    );
    for (const row of assigned) {
      let rep = result[row.company_id].find((r) => r.user_id === row.user_id);
      if (!rep) {
        rep = {
          user_id: row.user_id,
          name:
            [row.first_name, row.last_name].filter(Boolean).join(" ") ||
            "Former representative",
          origins: [],
        };
        result[row.company_id].push(rep);
      }
      rep.origins!.push(
        row.origin === "direct"
          ? { type: "direct" }
          : { type: "group", group_id: row.group_id, name: row.group_name },
      );
    }
    return result;
  }

  @InjectManager()
  async listProfiles(
    limit = 50,
    offset = 0,
    q?: string,
    @MedusaContext() context: Ctx = {},
  ) {
    const search = q?.trim()
      ? ` and (concat_ws(' ',u.first_name,u.last_name,u.email,sp.user_id) ilike ?)`
      : "";
    const searchBindings = q?.trim() ? [`%${q.trim()}%`] : [];
    const list = await rows(
      context,
      `select sp.*,json_build_object('id',u.id,'first_name',u.first_name,'last_name',u.last_name,'email',u.email) "user",(select count(*)::int from sales_assignment sa where sa.user_id=sp.user_id and sa.deleted_at is null) company_count,(select count(*)::int from sales_group_assignment sga where sga.user_id=sp.user_id and sga.deleted_at is null) group_count from sales_profile sp left join "user" u on u.id=sp.user_id and u.deleted_at is null where sp.deleted_at is null ${search} order by sp.created_at,sp.id limit ? offset ?`,
      [...searchBindings, limit, offset],
    );
    const count = (
      await rows(
        context,
        `select count(*)::int count from sales_profile sp left join "user" u on u.id=sp.user_id and u.deleted_at is null where sp.deleted_at is null ${search}`,
        searchBindings,
      )
    )[0].count;
    return { sales_representatives: list, count, limit, offset };
  }

  @InjectManager()
  async portfolio(
    userId: string,
    limit = 50,
    offset = 0,
    @MedusaContext() context: Ctx = {},
  ) {
    const profile = await this.getProfile(userId, context);
    if (!profile) missing("Sales representative not found");
    const predicate = this.portfolioQuery.portfolioPredicate("c.id", [userId]);
    const companies = await rows(
      context,
      `select c.id,c.name,c.status,c.currency_code from b2b_company c where c.deleted_at is null and ${predicate.sql} order by c.name,c.id limit ? offset ?`,
      [...predicate.bindings, limit, offset],
    );
    const count = (
      await rows(
        context,
        `select count(*)::int count from b2b_company c where c.deleted_at is null and ${predicate.sql}`,
        predicate.bindings,
      )
    )[0].count;
    const reps = await this.effectiveRepresentatives(
      companies.map((c: any) => c.id),
      context,
    );
    const groups = await rows(
      context,
      "select g.id,g.name from sales_group_assignment sga join b2b_company_group g on g.id=sga.company_group_id and g.deleted_at is null where sga.user_id=? and sga.deleted_at is null order by g.name,g.id",
      [userId],
    );
    const user =
      (
        await rows(
          context,
          'select id,first_name,last_name,email from "user" where id=? and deleted_at is null',
          [userId],
        )
      )[0] ?? null;
    return {
      sales_representative: { ...profile, user },
      companies: companies.map((c: any) => ({
        ...c,
        origins: reps[c.id].find((r) => r.user_id === userId)?.origins ?? [],
      })),
      groups,
      count,
      limit,
      offset,
    };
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
      if (old.company_id !== input.company_id || old.name !== input.name)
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

  @InjectManager()
  async report(
    input: {
      view: "current" | "historical";
      attribution?: "associated" | "responsible";
      user_id?: string;
      visible_user_id?: string;
      from?: string;
      to?: string;
      currency_code?: string;
      unassigned?: boolean;
    },
    @MedusaContext() context: Ctx = {},
  ) {
    if (input.view !== "historical" && input.attribution === "responsible")
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Responsible attribution is available in historical reports",
      );
    const filters = ["f.deleted_at is null", "f.state='committed'"],
      bindings: unknown[] = [];
    if (input.visible_user_id) {
      const predicate = this.portfolioQuery.portfolioPredicate("f.company_id", [
        input.visible_user_id,
      ]);
      filters.push(predicate.sql);
      bindings.push(...predicate.bindings);
    }
    if (input.user_id) {
      if (input.view === "current") {
        const predicate = this.portfolioQuery.portfolioPredicate(
          "f.company_id",
          [input.user_id],
        );
        filters.push(predicate.sql);
        bindings.push(...predicate.bindings);
      } else if (input.attribution === "responsible") {
        filters.push("f.responsible_user_id=?");
        bindings.push(input.user_id);
      } else {
        filters.push("f.representatives @> ?::jsonb");
        bindings.push(JSON.stringify([{ user_id: input.user_id }]));
      }
    }
    if (input.unassigned) {
      const predicate =
        this.portfolioQuery.anyRepresentativePredicate("f.company_id");
      filters.push(`not (${predicate.sql})`);
      bindings.push(...predicate.bindings);
    }
    if (input.from) {
      filters.push("f.occurred_at >= ?");
      bindings.push(input.from);
    }
    if (input.to) {
      filters.push("f.occurred_at < ?");
      bindings.push(input.to);
    }
    if (input.currency_code) {
      filters.push("f.currency_code=?");
      bindings.push(input.currency_code);
    }
    const facts = await rows(
      context,
      `select f.* from sales_fact f where ${filters.join(" and ")} order by occurred_at,id limit 10001`,
      bindings,
    );
    if (facts.length > 10000)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Narrow the report period: more than 10000 facts",
      );
    let nativeOrders: NativeSalesReportOrder[] = [];
    if (
      this.nativeOrderReader &&
      !(input.view === "historical" && input.user_id)
    ) {
      const predicates: string[] = ["true"];
      const parameters: unknown[] = [];
      for (const user of [
        input.visible_user_id,
        input.view === "current" ? input.user_id : undefined,
      ]) {
        if (!user) continue;
        const predicate = this.portfolioQuery.portfolioPredicate(
          "report_company.id",
          [user],
        );
        predicates.push(predicate.sql);
        parameters.push(...predicate.bindings);
      }
      if (input.unassigned) {
        const predicate =
          this.portfolioQuery.anyRepresentativePredicate("report_company.id");
        predicates.push(`not (${predicate.sql})`);
        parameters.push(...predicate.bindings);
      }
      const candidates = await this.nativeOrderReader(
        {
          company_filter: {
            sql: predicates.join(" and "),
            bindings: parameters,
          },
          // A prepared attribution must not be reclassified as an unknown committed sale.
          excluded_orders: {
            sql: "not exists(select 1 from sales_fact tracked where tracked.subject_type='order' and tracked.subject_id=report_order.id and tracked.name='order.placed' and tracked.deleted_at is null)",
            bindings: [],
          },
          from: input.from,
          to: input.to,
          currency_code: input.currency_code,
          limit: 10001 - facts.length,
        },
        context,
      );
      const seen = new Set<string>(
        facts
          .filter(
            (fact: any) =>
              fact.name === "order.placed" && fact.subject_type === "order",
          )
          .map((fact: any) => fact.subject_id),
      );
      nativeOrders = candidates.filter((order) => {
        if (seen.has(order.id)) return false;
        seen.add(order.id);
        return true;
      });
      if (facts.length + nativeOrders.length > 10000)
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Narrow the report period: more than 10000 facts and native orders",
        );
    }
    const contributions = [
      ...facts,
      ...nativeOrders.map((order) => ({
        name: "order.placed",
        company_id: order.company_id,
        subject_type: "order",
        subject_id: order.id,
        dedupe_key: `native-order:${order.id}`,
        occurred_at: order.created_at,
        currency_code: order.currency_code,
        amount: order.amount,
        representatives: [],
        responsible_user_id: null,
        payload: {
          reporting_source: "native_untracked",
          date_basis: "native_order.created_at",
          amount_basis: "native_current_total",
        },
      })),
    ];
    const current =
      input.view === "current"
        ? await this.effectiveRepresentatives(
            [...new Set<string>(contributions.map((f: any) => f.company_id))],
            context,
          )
        : {};
    let normalized: CommercialFact[] = contributions.map((f: any) =>
      normalizeFact({
        ...f,
        occurred_at: new Date(f.occurred_at).toISOString(),
        representatives:
          input.view === "current" ? current[f.company_id] : f.representatives,
        responsible_user_id:
          input.view === "current" ? null : f.responsible_user_id,
      }),
    );
    if (input.user_id)
      normalized = normalized.filter((f) =>
        input.attribution === "responsible"
          ? f.responsible_user_id === input.user_id
          : f.representatives.some((r) => r.user_id === input.user_id),
      );
    const result = reportFacts(normalized, input.attribution ?? "associated");
    const hasFollowups = (
      await rows(
        context,
        "select to_regclass('b2b_proposition') is not null present",
      )
    )[0]?.present;
    if (hasFollowups) {
      const followFilters = [
          "p.deleted_at is null",
          "p.follow_up_state='open'",
        ],
        followBindings: unknown[] = [];
      if (input.visible_user_id) {
        const p = this.portfolioQuery.portfolioPredicate("p.company_id", [
          input.visible_user_id,
        ]);
        followFilters.push(p.sql);
        followBindings.push(...p.bindings);
      }
      if (input.unassigned) {
        const predicate =
          this.portfolioQuery.anyRepresentativePredicate("p.company_id");
        followFilters.push(`not (${predicate.sql})`);
        followBindings.push(...predicate.bindings);
      }
      if (input.user_id) {
        followFilters.push("p.assignee_user_id=?");
        followBindings.push(input.user_id);
      }
      const pending = await rows(
        context,
        `select p.assignee_user_id user_id,concat_ws(' ',u.first_name,u.last_name) name,count(*)::int open_followups,count(*) filter(where p.follow_up_due_at<now())::int overdue_followups from b2b_proposition p left join "user" u on u.id=p.assignee_user_id where ${followFilters.join(" and ")} group by p.assignee_user_id,u.first_name,u.last_name`,
        followBindings,
      );
      for (const row of pending) {
        const userId = row.user_id ?? "unassigned";
        let target = result.rows.find((r) => r.user_id === userId);
        if (!target) {
          target = {
            user_id: userId,
            name: row.name || "Unassigned",
            currency_code: null,
            orders_count: 0,
            orders_total: "0",
            quote_requests_count: 0,
            sales_proposals_count: 0,
            open_followups: 0,
            overdue_followups: 0,
            cancelled_orders_count: 0,
            refunds_total: "0",
          };
          result.rows.push(target);
        }
        target.open_followups = row.open_followups;
        target.overdue_followups = row.overdue_followups;
      }
    }
    if (input.user_id)
      result.rows = result.rows.filter((r) => r.user_id === input.user_id);
    return {
      ...result,
      view: input.view,
      from: input.from ?? null,
      to: input.to ?? null,
      attribution: input.attribution ?? "associated",
      native_orders: {
        count: nativeOrders.length,
        date_basis: "native_order.created_at",
        amount_basis: "native_current_total",
        historical_attribution: "unknown",
      },
      followups_as_of: new Date().toISOString(),
      generated_at: new Date().toISOString(),
    };
  }
}
