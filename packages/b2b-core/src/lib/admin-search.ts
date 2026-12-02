import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import type { HttpTypes } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  Modules,
} from "@medusajs/framework/utils";
import { GET as nativeSearch } from "@medusajs/medusa/api/admin/search/route";
import {
  ADMIN_SEARCH_ENTITY_MAP,
  DEFAULT_ADMIN_SEARCH_ENTITY_NAMES,
  resolveSearchEntity,
} from "@medusajs/medusa/api/admin/search/search-entities";
import { filterReadableEntities } from "@medusajs/medusa/api/admin/utils/filter-readable-entities";
import { orderAttributionFilter } from "./order-segmentation";
import { b2bCustomerFilter, buyerCustomerFilter } from "./native-segmentation";
import {
  b2bPriceListFilter,
  b2bPromotionFilter,
  b2cPriceListFilter,
  b2cPromotionFilter,
} from "./commercial-segmentation";

/**
 * Segmented global Admin search.
 *
 * The native `/admin/search` reads orders, customers, price lists and
 * promotions through the Search Module index or `query.graph` without the
 * segment filters. Core serves these commerce entities itself, through
 * `query.graph` with the segment SQL predicate, so the filter applies before
 * count and pagination, also when an index exists for them. An index name
 * resolves to its entity through `listIndexes()`, like the native route.
 * Every other entity (catalog, regions, Company index...) stays on the native
 * handler, unchanged, with its index and its readable-entity filter.
 *
 * Relevance: commerce groups follow the native `q` filter of `query.graph`
 * (substring match on the searchable columns, default order) instead of the
 * index ranking, and return the native fallback field set.
 */

type Segment = "personal" | "company";
type SearchGroup = HttpTypes.AdminSearchResultGroup;
type SearchQuery = { q?: string; entity?: string[] };
type SearchIndexes = { listIndexes(): Promise<{ name: string; entity: string }[]> };

const commerceFilters: Record<string, Record<Segment, () => Record<string, unknown>>> = {
  order: {
    personal: () => orderAttributionFilter({ type: "personal" }),
    company: () => orderAttributionFilter({ type: "company" }),
  },
  customer: { personal: b2bCustomerFilter, company: buyerCustomerFilter },
  price_list: { personal: b2cPriceListFilter, company: b2bPriceListFilter },
  promotion: { personal: b2cPromotionFilter, company: b2bPromotionFilter },
};

const isCommerceEntity = (entity: string) =>
  Object.prototype.hasOwnProperty.call(commerceFilters, entity);

/** One commerce group, filtered in SQL before count and pagination. */
async function scopedGroup(
  req: AuthenticatedMedusaRequest,
  name: string,
  entity: string,
  segment: Segment,
  { q, skip, take }: { q?: string; skip: number; take: number },
): Promise<SearchGroup> {
  const config = ADMIN_SEARCH_ENTITY_MAP.get(entity)!;
  const { data, metadata } = await req.scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity,
      fields: config.fields,
      filters: {
        ...(config.filters ?? {}),
        ...(q ? { q: config.transformQuery ? config.transformQuery(q) : q } : {}),
        ...commerceFilters[entity][segment](),
      },
      pagination: { skip, take },
    });
  return {
    entity: name,
    data,
    count: metadata?.count ?? 0,
    offset: metadata?.skip ?? skip,
    limit: metadata?.take ?? take,
  };
}

/** The native handler on the shared entities only, read into a local value. */
async function sharedGroups(req: AuthenticatedMedusaRequest, entity: string[]) {
  let body: { results?: SearchGroup[] } | undefined;
  const request = Object.create(req, {
    validatedQuery: { value: { ...req.validatedQuery, entity } },
  });
  const reader = {
    json(payload: { results?: SearchGroup[] }) {
      body = payload;
      return reader;
    },
  };
  await nativeSearch(request, reader as unknown as MedusaResponse);
  return body?.results ?? [];
}

/**
 * GET handler with the native validator and response shape
 * `{ results: [{ entity, data, count, offset, limit }] }`. `personal` serves
 * the native route; `company` serves /admin/b2b/search. Both scope the commerce
 * entities to their segment and serve the shared entities natively.
 */
export function segmentedAdminSearch(segment: Segment) {
  return async function segmentedAdminSearchRoute(
    req: AuthenticatedMedusaRequest,
    res: MedusaResponse,
  ) {
    res.setHeader("Cache-Control", "private, no-store");
    const { q, entity } = req.validatedQuery as SearchQuery;
    const skip = req.queryConfig.pagination?.skip ?? 0;
    const take = req.queryConfig.pagination?.take ?? 20;
    const searchModule = req.scope.resolve<SearchIndexes | undefined>(Modules.SEARCH, {
      allowUnregistered: true,
    });
    const indexEntities = new Map(
      ((await searchModule?.listIndexes()) ?? []).map((index) => [index.name, index.entity]),
    );
    const entityOf = (name: string) => resolveSearchEntity(name, indexEntities);
    const commerce = (name: string) => isCommerceEntity(entityOf(name));

    // Same default set as the native route in both segments: every index, else
    // the fallback registry. Shared entities stay common to B2C and B2B.
    const names = entity?.length
      ? entity
      : searchModule && indexEntities.size
        ? [...indexEntities.keys()]
        : DEFAULT_ADMIN_SEARCH_ENTITY_NAMES;

    // Unreadable entities are dropped, as on the native route.
    const readable = new Set(
      await filterReadableEntities(req, [...new Set(names.filter(commerce).map(entityOf))]),
    );
    const scoped = names.filter((name) => commerce(name) && readable.has(entityOf(name)));
    const shared = names.filter((name) => !commerce(name));
    const groups = await Promise.all([
      ...scoped.map((name) =>
        scopedGroup(req, name, entityOf(name), segment, { q, skip, take }),
      ),
      shared.length ? sharedGroups(req, shared) : [],
    ]);
    const byEntity = new Map(groups.flat().map((group) => [group.entity, group]));
    res.json({
      results: names
        .filter((name) => byEntity.has(name))
        .map((name) => byEntity.get(name)!),
    });
  };
}
