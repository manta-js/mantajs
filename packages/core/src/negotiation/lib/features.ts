import { MedusaError } from "@medusajs/framework/utils";
export type NegotiationOrigin = "customer" | "merchant";
export type NegotiationFeature =
  | "quotation"
  | "sales-proposals"
  | {
      id: string;
      origins: readonly NegotiationOrigin[];
    };
// Registrations belong to one module instance and never grant actor/Company access.
const customOrigins = new WeakMap<
  object,
  Map<string, readonly NegotiationOrigin[]>
>();
type Scope = { resolve: (name: string) => unknown };
type Engine = { negotiationFeatures?: Set<string> };
function engine(scope: Scope): Engine {
  return scope.resolve("b2b_proposition_management") as Engine;
}
/** One shared module owns capabilities; facade loaders do not register a second ORM module. */
export function registerNegotiationFeature(
  scope: Scope,
  feature: NegotiationFeature,
): void {
  const id = typeof feature === "string" ? feature : feature?.id;
  const origins = typeof feature === "string" ? null : feature?.origins;
  if (
    (typeof feature === "string" &&
      feature !== "quotation" &&
      feature !== "sales-proposals") ||
    typeof id !== "string" ||
    !/^[a-z][a-z0-9-]{0,63}$/.test(id) ||
    (typeof feature !== "string" &&
      (id === "quotation" ||
        id === "sales-proposals" ||
        !Array.isArray(origins) ||
        !origins.length ||
        origins.some(
          (origin) => origin !== "customer" && origin !== "merchant",
        )))
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Unknown negotiation feature or origins",
    );
  const service = engine(scope);
  if (!(service.negotiationFeatures instanceof Set))
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "The shared negotiation engine must support feature registration",
    );
  if (service.negotiationFeatures.has(id))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Negotiation feature ${id} is already registered`,
    );
  service.negotiationFeatures.add(id);
  if (origins) {
    const registry = customOrigins.get(service) ?? new Map();
    registry.set(id, Object.freeze([...origins]));
    customOrigins.set(service, registry);
  }
}
export function negotiationFeatures(scope: Scope) {
  const service = engine(scope);
  const features = service.negotiationFeatures;
  const extensions = customOrigins.get(service);
  const enabled = (origin: NegotiationOrigin) =>
    [...(extensions?.entries() ?? [])].some(
      ([id, origins]) => features?.has(id) && origins.includes(origin),
    );
  // Historical structural mocks have no registry. Runtime services always do.
  return {
    customer: (features?.has("quotation") ?? false) || enabled("customer"),
    merchant:
      (features?.has("sales-proposals") ?? false) || enabled("merchant"),
  };
}
export function assertNegotiationOrigin(
  scope: Scope,
  origin: "customer" | "merchant",
) {
  if (!negotiationFeatures(scope)[origin])
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "This negotiation feature is not installed",
    );
}
