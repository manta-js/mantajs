import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";

/**
 * Field expansions across commerce relations.
 *
 * Native Admin routes accept `fields` relation paths that the query graph
 * follows without the segment filters. Core scopes the commerce relations it
 * serves itself (Customer `orders` and group members) and refuses, with a 400
 * before any query, every path that would cross from one order or customer to
 * other orders or customers: `orders.customer.orders.id` on a customer,
 * `customer.orders.id` on an order, `order.customer.groups.customers` on a
 * return. Direct relations stay available: `customer.*` on an order,
 * `order.*` on a return, `orders.*` on a customer.
 */

/** Graph states reached while walking a field path. */
type State = "customer" | "group" | "order" | "record" | "leaf";

/** Relation segments leading to orders, customers or their Company links. */
const commerceSegments = new Set([
  "orders",
  "order",
  "draft_orders",
  "customer",
  "customers",
  "b2b_context",
  "b2b_buyers",
  "buyers",
  "order_contexts",
  "cart_contexts",
]);

/**
 * Allowed hops. Customer `orders` and group `customers` are scoped by Core;
 * a single `order` or `customer` is the record's own order or customer.
 */
const hops: Record<State, Record<string, State>> = {
  customer: { orders: "order", "groups.customers": "customer" },
  group: { customers: "customer" },
  order: { customer: "leaf" },
  record: { order: "order", customer: "leaf" },
  leaf: {},
};

const families: [RegExp, State][] = [
  [/^\/admin\/(?:b2b\/)?(?:customers|buyers)(?:\/|$)/i, "customer"],
  [/^\/admin\/b2b\/companies\/[^/]+\/buyer-candidates(?:\/|$)/i, "customer"],
  [/^\/admin\/customer-groups(?:\/|$)/i, "group"],
  [/^\/admin\/(?:b2b\/)?(?:orders|draft-orders|order-edits)(?:\/|$)/i, "order"],
  [/^\/admin\/b2b\/companies\/[^/]+\/orders(?:\/|$)/i, "order"],
];

export function fieldFamily(path: string): State {
  return families.find(([prefix]) => prefix.test(path))?.[1] ?? "record";
}

/** Path segments without the native `+`/`-` and `*` markers. */
function segmentsOf(field: string) {
  return field
    .trim()
    .replace(/^[+-]/, "")
    .replace(/^\*/, "")
    .split(".")
    .filter((segment) => segment && segment !== "*");
}

/** True when every commerce relation of `field` is an allowed hop. */
export function allowedCommerceField(field: string, root: State) {
  const segments = segmentsOf(field);
  // Opaque JSON: `metadata.orders` names a key, not a relation.
  if (segments[0] === "metadata") return true;
  let state = root;
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    if (state === "customer" && segment === "groups" && segments[index + 1] === "customers") {
      index++;
      state = hops.customer["groups.customers"];
      continue;
    }
    if (!commerceSegments.has(segment)) continue;
    const next = hops[state][segment];
    if (!next) return false;
    state = next;
  }
  return true;
}

function requestedFields(query: unknown) {
  const raw = (query as { fields?: unknown } | undefined)?.fields;
  return [raw]
    .flat()
    .filter((value): value is string => typeof value === "string")
    .flatMap((value) => value.split(","))
    .filter((field) => field.trim());
}

/** Forward relations used by native screens stay available. Reverse relations
 * can leave the selected offer and cannot inherit its commercial scope. */
function crossOfferField(field: string, family: "promotions" | "campaigns") {
  const segments = segmentsOf(field).map((segment) => segment.replace(/^[*+-]+/, "").toLowerCase());
  if (segments[0] === "metadata") return false;
  if (segments.some((segment) => ["promotion", "method_target_rules", "method_buy_rules"].includes(segment))) return true;
  if (family === "promotions")
    return segments.some((segment, index) => segment === "promotions" || segment === "campaigns" || (segment === "campaign" && index !== 0));
  return segments.some((segment, index) => segment === "campaign" || segment === "campaigns" || (segment === "promotions" && index !== 0));
}

/**
 * Admin middleware before every native validator: refuses cross-commerce
 * expansions with an explicit 400. Default fields are server-defined.
 */
export async function rejectCrossCommerceFields(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  const path = req.originalUrl.split("?")[0];
  const offerFamily = path.match(/^\/admin\/(?:b2b\/)?(promotions|campaigns)(?:\/|$)/i)?.[1]?.toLowerCase() as "promotions" | "campaigns" | undefined;
  if (offerFamily) {
    const refused = requestedFields(req.query).filter((field) => crossOfferField(field, offerFamily));
    if (refused.length)
      throw new MedusaError(MedusaError.Types.INVALID_DATA,
        `Fields cross promotion or campaign relations and are not supported: ${refused.map((field) => field.trim()).join(", ")}`);
  }
  const root = fieldFamily(path);
  const refused = requestedFields(req.query).filter(
    (field) => !allowedCommerceField(field, root),
  );
  if (refused.length)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Fields cross order or customer relations and are not supported: ${refused
        .map((field) => field.trim())
        .join(", ")}`,
    );
  return next();
}
