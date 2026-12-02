import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import {
  ContainerRegistrationKeys,
  remoteQueryObjectFromString,
} from "@medusajs/framework/utils";
import { createCustomerGroupsWorkflow } from "@medusajs/medusa/core-flows";
import {
  customerGroupFields,
  refetchB2CCustomerGroup,
  withB2CMembers,
} from "../../../lib/native-segmentation";

/**
 * Native customer group list. Count and pagination apply to groups; expanded
 * members are read in SQL with the B2C filter.
 */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  const { group, members } = customerGroupFields(req.queryConfig.fields);
  const { rows, metadata } = await req.scope.resolve(
    ContainerRegistrationKeys.REMOTE_QUERY,
  )(
    remoteQueryObjectFromString({
      entryPoint: "customer_group",
      variables: { filters: req.filterableFields, ...req.queryConfig.pagination },
      fields: group,
    }),
  );
  return res.json({
    customer_groups: await withB2CMembers(req.scope, rows, members),
    count: metadata.count,
    offset: metadata.skip,
    limit: metadata.take,
  });
}

/** Native creation; the response expands B2C members only. */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const { result } = await createCustomerGroupsWorkflow(req.scope).run({
    input: {
      customersData: [
        {
          ...(req.validatedBody as Record<string, unknown>),
          created_by: req.auth_context.actor_id,
        } as any,
      ],
    },
  });
  res.setHeader("Cache-Control", "private, no-store");
  return res.status(200).json({
    customer_group: await refetchB2CCustomerGroup(
      req.scope,
      result[0].id,
      req.queryConfig.fields,
    ),
  });
}
