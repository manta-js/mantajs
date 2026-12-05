import { MedusaError } from "@medusajs/framework/utils";
import { AsyncLocalStorage } from "node:async_hooks";
import { asValue } from "@medusajs/framework/awilix";
import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
const sorted = (keys: unknown[]) =>
  [
    ...new Set(keys.filter((k): k is string => typeof k === "string" && !!k)),
  ].sort();
const list = (value: any): any[] => (Array.isArray(value) ? value : []);
type Lease = { keys: Set<string>; active: boolean };
// Request-local execution context; never modifies the global native service.
// Active tokens prevent detached callbacks from reusing an expired lock context.
export class NativeStockCoordinator {
  private context = new AsyncLocalStorage<Lease>();
  private outer: Lease | undefined;
  private activeWrites = 0;
  private terminal = false;
  private complete?: () => void;
  constructor(
    private locking: any,
    private keys: string[],
  ) {}
  private owns(keys: string[]) {
    const lease = this.context.getStore();
    return (
      (lease?.active && keys.every((k) => lease.keys.has(k))) ||
      (this.outer?.active && keys.every((k) => this.outer!.keys.has(k)))
    );
  }
  async execute(
    keys: string | string[],
    job: () => Promise<any>,
    args?: any,
    sharedContext?: any,
  ): Promise<any> {
    const ordered = sorted(Array.isArray(keys) ? keys : [keys]);
    if (this.owns(ordered)) return job();
    return this.locking.execute(
      ordered,
      async () => {
        const lease = { keys: new Set(ordered), active: true };
        try {
          return await this.context.run(lease, job);
        } finally {
          lease.active = false;
        }
      },
      args,
      sharedContext,
    );
  }
  private endIfIdle() {
    if (this.terminal && this.activeWrites === 0) {
      if (this.outer) this.outer.active = false;
      this.complete?.();
    }
  }
  private async writing(job: () => Promise<any>) {
    this.activeWrites++;
    try {
      return await job();
    } finally {
      this.activeWrites--;
      this.endIfIdle();
    }
  }
  inventory(native: any) {
    const levelWrites = new Set([
      "createInventoryLevels",
      "updateInventoryLevels",
      "deleteInventoryLevels",
      "softDeleteInventoryLevels",
      "restoreInventoryLevels",
      "deleteInventoryItems",
      "softDeleteInventoryItems",
      "restoreInventoryItems",
    ]);
    return new Proxy(native, {
      get: (target, key) => {
        const value = Reflect.get(target, key);
        if (typeof value !== "function") return value;
        if (key === "adjustInventory")
          return (...args: any[]) => {
            const items = Array.isArray(args[0])
              ? args[0].map((a: any) => a.inventoryItemId)
              : [args[0]];
            return this.writing(() =>
              this.execute(sorted(items), () => value.apply(target, args)),
            );
          };
        if (levelWrites.has(String(key)))
          return (...args: any[]) => {
            if (!this.keys.length)
              throw new MedusaError(
                MedusaError.Types.UNEXPECTED_STATE,
                "This native stock path requires explicit inventory-item coordination",
              );
            return this.writing(() =>
              this.execute(this.keys, () => value.apply(target, args)),
            );
          };
        return value.bind(target);
      },
    });
  }
  lockingFacade() {
    return new Proxy(this.locking, {
      get: (target, key) =>
        key === "execute"
          ? this.execute.bind(this)
          : typeof target[key] === "function"
            ? target[key].bind(target)
            : target[key],
    });
  }
  // next() merely dispatches Express. Hold until response completion AND any native
  // write already running has settled. Later work after disconnect reacquires locks
  // through the request-scoped service facade, rather than inheriting a stale lease.
  async response(res: any, next: () => void) {
    const done = new Promise<void>((resolve) => {
      this.complete = resolve;
    });
    const terminal = () => {
      this.terminal = true;
      this.endIfIdle();
    };
    res.once("finish", terminal);
    res.once("close", terminal);
    res.once("error", terminal);
    try {
      await this.locking.execute(
        this.keys,
        async () => {
          if (this.terminal) return;
          this.outer = { keys: new Set(this.keys), active: true };
          try {
            next();
            await done;
          } finally {
            this.outer.active = false;
          }
        },
        { timeout: 30 },
      );
    } finally {
      res.off("finish", terminal);
      res.off("close", terminal);
      res.off("error", terminal);
    }
  }
}
async function inventoryKeys(req: MedusaRequest) {
  const body: any = req.validatedBody || req.body || {},
    keys: unknown[] = [];
  if (req.params.id) keys.push(req.params.id);
  const levelIds: unknown[] = [...list(body.delete)];
  for (const row of [...list(body.create), ...list(body.update)]) {
    keys.push(row?.inventory_item_id);
    if (row?.id) levelIds.push(row.id);
  }
  const ids = sorted(levelIds);
  if (ids.length) {
    const { data } = await req.scope
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "inventory_level",
        fields: ["inventory_item_id"],
        filters: { id: ids },
        pagination: { take: ids.length },
      });
    keys.push(...data.map((r: any) => r.inventory_item_id));
  }
  return sorted(keys);
}
function scopeCoordinator(req: MedusaRequest, keys: string[]) {
  const native = req.scope.resolve(Modules.INVENTORY),
    locking = req.scope.resolve(Modules.LOCKING);
  const coordinator = new NativeStockCoordinator(locking, keys);
  req.scope.register({
    [Modules.INVENTORY]: asValue(coordinator.inventory(native)),
    [Modules.LOCKING]: asValue(coordinator.lockingFacade()),
  });
  return coordinator;
}
const coordinatedRequests = new WeakSet<object>();
export async function coordinateNativeLevels(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  try {
    if (coordinatedRequests.has(req)) return next();
    const keys = await inventoryKeys(req);
    if (!keys.length) return next();
    coordinatedRequests.add(req);
    await scopeCoordinator(req, keys).response(res, next);
  } catch (error) {
    next(error);
  }
}
export function coordinateNativeOrderFulfillment(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  // Installed create/cancel Order fulfillment calls adjustInventoryLevelsStep,
  // which already executes item locks (including compensation). Sort its keys;
  // the Inventory facade also guards a direct adjustInventory call, reusing the
  // active execute lease instead of double-acquiring. No whole-response order lock.
  try {
    scopeCoordinator(req, []);
    next();
  } catch (error) {
    next(error);
  }
}
