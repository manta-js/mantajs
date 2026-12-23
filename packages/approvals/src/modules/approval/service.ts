import { createHash, randomUUID } from "node:crypto";
import type { Context } from "@medusajs/framework/types";
import type { EntityManager } from "@medusajs/framework/mikro-orm/postgresql";
import {
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaService,
  MedusaError,
} from "@medusajs/framework/utils";
import { Approval as ApprovalModel } from "./models/approval";
import { ApprovalStatus } from "./models/approval-status";
import { ApprovalSettings } from "./models/approval-settings";
import {
  ApprovalPolicy,
  ApprovalBudget,
  ApprovalReservation,
  ApprovalOutbox,
} from "./models/runtime";
import {
  approvalCommandError,
  preparePlacement,
  canPlace,
  completePlacement,
  compensatePlacement,
  requestApproval,
  decideApproval,
  periodOf,
  amount,
  decimal,
} from "../../lib/flow";
import type {
  ApprovalPort,
  Decision,
  Actor,
  Placement,
  Receipt,
  Approval,
  Policy,
  Budget,
  Reservation,
} from "../../lib/types";
type Ctx = Context<EntityManager>;
const key = (parts: unknown[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");
type Command =
  | { kind: "prepare" | "request"; input: Placement }
  | { kind: "complete" | "compensate"; receipt: Receipt; order_id?: string }
  | ({ kind: "decide" } & Decision)
  | { kind: "invalidate"; id: string; actor: Actor };
/** Privileged persistence boundary. HTTP and extension adapters MUST resolve active
 * Company membership afresh; never pass a role or monetary amount from client input. */
export default class ApprovalModuleService extends MedusaService({
  Approval: ApprovalModel,
  ApprovalStatus,
  ApprovalSettings,
  ApprovalPolicy,
  ApprovalBudget,
  ApprovalReservation,
  ApprovalOutbox,
}) {
  @InjectManager()
  async preparePlacement(input: Placement, @MedusaContext() context: Ctx = {}) {
    return this.command_(
      { kind: "prepare", input },
      context,
    ) as Promise<Receipt | null>;
  }
  @InjectManager()
  async canPlace(input: Placement, @MedusaContext() context: Ctx = {}) {
    const manager = context.transactionManager ?? context.manager!;
    const policyId = `apolicy_${key([input.company_id, input.buyer_id])}`;
    const policy = (
      await manager.execute<Policy[]>(
        `select id,company_id,buyer_id,currency_code,mode,"limit"::text,version from approval_policy where id=? and deleted_at is null`,
        [policyId],
      )
    )[0] ?? {
      id: policyId,
      company_id: input.company_id,
      buyer_id: input.buyer_id,
      currency_code: input.currency_code,
      mode: "unlimited",
      limit: "0",
      version: 0,
    };
    const period = periodOf(new Date()),
      id = `abudget_${key([input.company_id, input.buyer_id, input.currency_code, period])}`;
    const existing = (
      await manager.execute<Budget[]>(
        `select id,company_id,buyer_id,currency_code,period,reserved::text,committed::text from approval_budget where id=?`,
        [id],
      )
    )[0];
    const port = this.port_(manager, policy, id);
    return canPlace(
      {
        ...port,
        budget: async () =>
          existing ?? {
            id,
            company_id: input.company_id,
            buyer_id: input.buyer_id,
            currency_code: input.currency_code,
            period,
            reserved: "0",
            committed: "0",
          },
      },
      input,
    );
  }
  @InjectManager()
  async requestApproval(input: Placement, @MedusaContext() context: Ctx = {}) {
    return this.command_(
      { kind: "request", input },
      context,
    ) as Promise<Approval>;
  }
  @InjectManager()
  async decideApproval(input: Decision, @MedusaContext() context: Ctx = {}) {
    return this.command_(
      { kind: "decide", ...input },
      context,
    ) as Promise<Approval>;
  }
  @InjectManager()
  async invalidateApproval(
    input: { id: string; actor: Actor },
    @MedusaContext() context: Ctx = {},
  ) {
    return this.command_(
      { kind: "invalidate", ...input },
      context,
    ) as Promise<Approval>;
  }
  @InjectManager()
  async completePlacement(
    input: { receipt: Receipt; order_id: string },
    @MedusaContext() context: Ctx = {},
  ) {
    return this.command_({ kind: "complete", ...input }, context);
  }
  @InjectManager()
  async compensatePlacement(
    input: { receipt: Receipt },
    @MedusaContext() context: Ctx = {},
  ) {
    return this.command_({ kind: "compensate", ...input }, context);
  }
  @InjectManager()
  async assertResourceMutable(
    input: { type: "draft_order" | "cart"; id: string },
    @MedusaContext() context: Ctx = {},
  ) {
    return this.assertCartMutable(input.id, context);
  }
  @InjectManager()
  async assertCartMutable(cart_id: string, @MedusaContext() context: Ctx = {}) {
    const rows = await (context.transactionManager ?? context.manager!).execute(
      `select id from approval where cart_id=? and status in ('pending','approved') and consumed_order_id is null and deleted_at is null`,
      [cart_id],
    );
    if (rows.length)
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Approval must be invalidated before mutation",
      );
  }
  @InjectManager()
  async activeForResource(
    cart_id: string,
    @MedusaContext() context: Ctx = {},
  ): Promise<Approval | undefined> {
    const [row] = await (
      context.transactionManager ?? context.manager!
    ).execute<{ data: Approval }[]>(
      `select data from approval where cart_id=? and status in ('pending','approved') and consumed_order_id is null and deleted_at is null`,
      [cart_id],
    );
    return row?.data;
  }
  @InjectManager()
  async spending(
    input: { actor: Actor; period?: string },
    @MedusaContext() context: Ctx = {},
  ) {
    if (input.actor.role !== "admin")
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "Company admin required",
      );
    const period = input.period ?? periodOf(new Date());
    if (!/^\d{4}-(0[1-9]|1[012])-01T00:00:00\.000Z$/.test(period))
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid month");
    const manager = context.transactionManager ?? context.manager!;
    const params = [input.actor.company_id, period];
    const budgets = await manager.execute<
      Pick<Budget, "buyer_id" | "currency_code" | "reserved" | "committed">[]
    >(
      `select buyer_id,currency_code,reserved::text,committed::text from approval_budget where company_id=? and period=? and deleted_at is null order by buyer_id,currency_code`,
      params,
    );
    const orders = await manager.execute<
      {
        buyer_id: string;
        currency_code: string;
        order_id: string;
        amount: string;
        placed_at: string;
      }[]
    >(
      `select b.buyer_id,b.currency_code,r.data->>'order_id' as order_id,r.data->>'amount' as amount,r.updated_at as placed_at from approval_budget b join approval_reservation r on r.budget_id=b.id where b.company_id=? and b.period=? and b.deleted_at is null and r.deleted_at is null and r.data->>'status'='committed' order by r.updated_at desc,r.id`,
      params,
    );
    return { period, budgets, orders };
  }
  @InjectManager()
  async pendingOutbox(@MedusaContext() context: Ctx = {}) {
    return (context.transactionManager ?? context.manager!).execute<
      import("../../lib/types").Outbox[]
    >(
      `select id,event,approval_id,company_id,buyer_id,status from approval_outbox where status='pending' and deleted_at is null order by created_at,id limit 50`,
    );
  }
  @InjectManager()
  async markOutboxSubmitted(id: string, @MedusaContext() context: Ctx = {}) {
    await (context.transactionManager ?? context.manager!).execute(
      `update approval_outbox set status='sent',updated_at=now() where id=? and status='pending'`,
      [id],
    );
  }
  @InjectManager()
  async setPolicy(
    input: {
      company_id: string;
      buyer_id: string;
      currency_code: string;
      mode: Policy["mode"];
      limit: string;
    },
    @MedusaContext() context: Ctx = {},
  ) {
    return this.setLimit_(input, context);
  }
  @InjectTransactionManager()
  protected async setLimit_(
    input: {
      company_id: string;
      buyer_id: string;
      currency_code: string;
      mode: Policy["mode"];
      limit: string;
    },
    @MedusaContext() context: Ctx = {},
  ) {
    if (!/^[a-z]{3}$/.test(input.currency_code))
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Currency required",
      );
    let limit: string;
    try {
      limit = decimal(amount(input.limit));
    } catch {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Invalid exact spending limit",
      );
    }
    if (
      !["always", "unlimited", "per_order", "monthly"].includes(input.mode) ||
      ["monthly", "per_order"].includes(input.mode) !== amount(limit) > 0n
    )
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Invalid spending policy",
      );
    const id = `apolicy_${key([input.company_id, input.buyer_id])}`;
    // Policy and budget lock order is consistent with every placement transaction.
    await context.transactionManager!.execute(
      `select pg_advisory_xact_lock(hashtextextended(?,0))`,
      [id],
    );
    await context.transactionManager!.execute(
      `insert into approval_policy(id,company_id,buyer_id,currency_code,mode,"limit",raw_limit,version) values(?,?,?,?,?,?,jsonb_build_object('value',?::text,'precision',20),1) on conflict(id) do update set currency_code=excluded.currency_code,mode=excluded.mode,"limit"=excluded."limit",raw_limit=excluded.raw_limit,version=approval_policy.version+1,updated_at=now() where approval_policy.mode is distinct from excluded.mode or approval_policy.currency_code is distinct from excluded.currency_code or approval_policy."limit" is distinct from excluded."limit"`,
      [
        id,
        input.company_id,
        input.buyer_id,
        input.currency_code,
        input.mode,
        limit,
        limit,
      ],
    );
  }
  @InjectTransactionManager()
  protected async command_(
    command: Command,
    @MedusaContext() context: Ctx = {},
  ) {
    const manager = context.transactionManager!;
    let input: Placement | undefined;
    let forcedBudget: Budget | undefined;
    if ("input" in command) input = command.input;
    else if ("receipt" in command) {
      const [budget] = await manager.execute<Budget[]>(
        `select * from approval_budget where id=? and deleted_at is null`,
        [command.receipt.budget_id],
      );
      if (!budget)
        throw new MedusaError(
          MedusaError.Types.NOT_FOUND,
          "Approval budget missing",
        );
      forcedBudget = budget;
    } else {
      const [row] = await manager.execute<{ data: Approval }[]>(
        `select data from approval where id=? and deleted_at is null`,
        [command.id],
      );
      if (!row)
        throw new MedusaError(MedusaError.Types.NOT_FOUND, "Approval missing");
      input = {
        ...row.data,
        role: "member",
        idempotency_key: `decision:${command.id}`,
      };
    }
    const target = input ?? forcedBudget!;
    const policyId = `apolicy_${key([target.company_id, target.buyer_id])}`;
    await manager.execute(
      `select pg_advisory_xact_lock(hashtextextended(?,0))`,
      [policyId],
    );
    const period = forcedBudget?.period ?? periodOf(new Date());
    const budgetId =
      forcedBudget?.id ??
      `abudget_${key([target.company_id, target.buyer_id, target.currency_code, period])}`;
    await manager.execute(
      `insert into approval_budget(id,company_id,buyer_id,currency_code,period,reserved,committed) values(?,?,?,?,?,0,0) on conflict(id) do nothing`,
      [
        budgetId,
        target.company_id,
        target.buyer_id,
        target.currency_code,
        period,
      ],
    );
    await manager.execute(
      `select id from approval_budget where id=? for update`,
      [budgetId],
    );
    const policy: Policy = (
      await manager.execute<Policy[]>(
        `select id,company_id,buyer_id,currency_code,mode,"limit"::text,version from approval_policy where id=? and deleted_at is null`,
        [policyId],
      )
    )[0] ?? {
      id: policyId,
      company_id: target.company_id,
      buyer_id: target.buyer_id,
      currency_code: target.currency_code,
      mode: "unlimited",
      limit: "0",
      version: 0,
    };
    const port = this.port_(manager, policy, budgetId);
    try {
      switch (command.kind) {
        case "prepare":
          return await preparePlacement(port, command.input);
        case "request":
          return await requestApproval(port, command.input);
        case "complete":
          return await completePlacement(
            port,
            command.receipt,
            command.order_id!,
          );
        case "compensate":
          return await compensatePlacement(port, command.receipt);
        case "decide":
          return await decideApproval(port, command);
        case "invalidate": {
          const approval = await port.approval(command.id);
          if (
            !approval ||
            approval.company_id !== command.actor.company_id ||
            (command.actor.role !== "admin" &&
              approval.buyer_id !== command.actor.buyer_id) ||
            approval.reservation_id ||
            approval.consumed_order_id
          )
            throw new MedusaError(
              MedusaError.Types.NOT_ALLOWED,
              "Approval cannot be invalidated",
            );
          if (approval.status === "invalidated") return approval;
          if (approval.status === "rejected")
            throw new MedusaError(
              MedusaError.Types.NOT_ALLOWED,
              "Rejected requests are final",
            );
          const next = {
            ...approval,
            status: "invalidated" as const,
            invalidated_by: command.actor.buyer_id,
            invalidated_at: new Date().toISOString(),
          };
          await port.saveApproval(next);
          await port.outbox({
            id: `${approval.id}:invalidated`,
            event: "approval.invalidated",
            approval_id: approval.id,
            company_id: approval.company_id,
            buyer_id: approval.buyer_id,
            status: "pending",
          });
          return next;
        }
      }
    } catch (error) {
      throw approvalCommandError(error);
    }
  }
  private port_(
    manager: EntityManager,
    policy: Policy,
    budgetId: string,
  ): ApprovalPort {
    const read = async <T>(
      table: string,
      id: string,
    ): Promise<T | undefined> => {
      const [row] = await manager.execute<{ data: T }[]>(
        `select data from ${table} where id=? and deleted_at is null`,
        [id],
      );
      return row?.data;
    };
    return {
      policy: async () => policy,
      budget: async () =>
        (
          await manager.execute<Budget[]>(
            `select id,company_id,buyer_id,currency_code,period,reserved::text,committed::text from approval_budget where id=?`,
            [budgetId],
          )
        )[0],
      saveBudget: async (v) => {
        await manager.execute(
          `update approval_budget set reserved=?,committed=?,raw_reserved=jsonb_build_object('value',?::text,'precision',20),raw_committed=jsonb_build_object('value',?::text,'precision',20),updated_at=now() where id=?`,
          [v.reserved, v.committed, v.reserved, v.committed, v.id],
        );
      },
      reservation: async (key) => {
        const [row] = await manager.execute<{ data: Reservation }[]>(
          `select data from approval_reservation where idempotency_key=? and deleted_at is null`,
          [key],
        );
        return row?.data;
      },
      reservationById: async (id) =>
        read<Reservation>("approval_reservation", id),
      reservationForSnapshot: async (hash) => {
        const [row] = await manager.execute<{ data: Reservation }[]>(
          `select data from approval_reservation where budget_id=? and data->>'snapshot_hash'=? and data->>'status' in ('held','committed') and deleted_at is null order by created_at desc limit 1`,
          [budgetId, hash],
        );
        return row?.data;
      },
      saveReservation: async (v) => {
        await manager.execute(
          `insert into approval_reservation(id,budget_id,idempotency_key,data) values(?,?,?,?::jsonb) on conflict(id) do update set data=excluded.data,updated_at=now()`,
          [v.id, v.budget_id, v.idempotency_key, JSON.stringify(v)],
        );
      },
      approval: async (id) => read<Approval>("approval", id),
      cartApproval: async (cart) => {
        const [row] = await manager.execute<{ data: Approval }[]>(
          `select data from approval where cart_id=? and status in ('pending','approved') and consumed_order_id is null and deleted_at is null`,
          [cart],
        );
        return row?.data;
      },
      saveApproval: async (v) => {
        await manager.execute(
          `insert into approval(id,cart_id,type,status,created_by,handled_by,company_id,buyer_id,consumed_order_id,data) values(?,?,?,?,?,?,?,?,?,?::jsonb) on conflict(id) do update set status=excluded.status,handled_by=excluded.handled_by,consumed_order_id=excluded.consumed_order_id,data=excluded.data,updated_at=now()`,
          [
            v.id,
            v.cart_id,
            v.type,
            v.status,
            v.customer_id,
            v.handled_by,
            v.company_id,
            v.buyer_id,
            v.consumed_order_id,
            JSON.stringify(v),
          ],
        );
        await manager.execute(
          `insert into approval_status(id,cart_id,status) values(?,?,?) on conflict(cart_id) do update set status=excluded.status,updated_at=now()`,
          [`astat_${key([v.cart_id])}`, v.cart_id, v.status],
        );
      },
      outbox: async (v) => {
        await manager.execute(
          `insert into approval_outbox(id,event,approval_id,company_id,buyer_id,status) values(?,?,?,?,?,?) on conflict(id) do nothing`,
          [v.id, v.event, v.approval_id, v.company_id, v.buyer_id, v.status],
        );
      },
      id: () => `ares_${randomUUID()}`,
    };
  }
}
