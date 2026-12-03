import {
  defineSearchIndex,
  graphConsume,
  graphSeed,
  search,
} from "@medusajs/framework/utils";
import { companyDocuments, companyFields } from "../lib/company-directory";
import {
  companyDeleted,
  companyEventIds,
  companySearchRefreshEvent,
} from "../lib/company-search-events";

// Private Admin index: never add this entity to configureStoreSearch. The
// contact projection is searchable but is deliberately not retrievable.
export default defineSearchIndex({
  name: "b2b_company",
  entity: "b2b_company",
  fields: search.define({
    id: search.keyword().filterable().sortable(),
    name: search.text().sortable(),
    normalized_name: search.text().searchable({ weight: 3 }).retrievable(false),
    slug: search.keyword().searchable({ weight: 2 }).sortable(),
    status: search.keyword().filterable().sortable(),
    currency_code: search.keyword().filterable().sortable(),
    country_code: search.keyword().filterable().sortable(),
    city: search.keyword().filterable().sortable(),
    normalized_city: search.text().searchable().retrievable(false),
    created_at: search.date().sortable(),
    updated_at: search.date().sortable(),
    contact_text: search.text().searchable({ weight: 1 }).retrievable(false),
    address_ids: search.keyword().array().filterable().retrievable(false),
    buyer_ids: search.keyword().array().filterable().retrievable(false),
    customer_ids: search.keyword().array().filterable().retrievable(false),
  }),
  settings: { typo_tolerance: { enabled: true } },
  events: [companySearchRefreshEvent],
  seed: graphSeed({ fields: companyFields, transform: companyDocuments }),
  consume: (event, context) => graphConsume({
    fields: companyFields,
    transform: companyDocuments,
    resolve_ids: companyEventIds,
    is_delete: companyDeleted,
  })(event.data, context),
});
