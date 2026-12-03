import { useState } from "react";
import { Heading } from "@medusajs/ui";
import { ResourcePicker } from "../components/resource-picker";
import type { Row } from "../lib/api";

export function useOfferTargeting() {
  const [companies, setCompanies] = useState<Row[]>([]);
  const [groups, setGroups] = useState<Row[]>([]);

  return {
    fields: (
      <div className="flex flex-col gap-y-4">
        <Heading level="h2">Company availability</Heading>
        <ResourcePicker
          path="/admin/b2b/companies"
          collection="companies"
          label="Companies"
          selected={companies}
          onChange={setCompanies}
          multiple
        />
        <ResourcePicker
          path="/admin/b2b/company-groups"
          collection="company_groups"
          label="Company groups"
          selected={groups}
          onChange={setGroups}
          multiple
        />
      </div>
    ),
    payload: companies.length || groups.length
      ? {
          additional_data: {
            b2b_audience: {
              company_ids: companies.map(({ id }) => id),
              company_group_ids: groups.map(({ id }) => id),
            },
          },
        }
      : {},
  };
}
