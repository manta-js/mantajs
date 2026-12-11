import { withSalesFilter } from "../sales-scope";
import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
  remoteQueryObjectFromString,
} from "@medusajs/framework/utils";
import {
  createCustomerAddressesWorkflow,
  deleteCustomerAddressesWorkflow,
  linkCustomerGroupsToCustomerWorkflow,
  updateCustomerAddressesWorkflow,
  updateCustomersWorkflow,
} from "@medusajs/medusa/core-flows";
import { refetchCustomer } from "@medusajs/medusa/api/admin/customers/helpers";
import { withBuyerLifecycle } from "./buyer-lifecycle";
import { withBuyerCompanies } from "./buyers";
import {
  buyerCustomerFilter,
  customerRelationFields,
  refetchScopedCustomer,
  withScopedCustomerRelations,
} from "./native-segmentation";
import type { OrderAttribution } from "./order-segmentation";

/**
 * Native customer handlers with scoped commerce relations. Native customers
 * expand personal orders; Buyers expand Company orders. Both expand B2C group
 * members. Inputs, workflows, validation and response formats stay native.
 */
export type CustomerSegment = {
  attribution: OrderAttribution;
  /** SQL segment added to the list filters, created per request. */
  filter?: () => Record<string, unknown>;
  /** Extra read-only fields on list and detail reads (Buyer Companies). */
  decorate?: (scope: MedusaContainer, customers: any[]) => Promise<any[]>;
  notFound: (id: string) => string;
};

type Req = AuthenticatedMedusaRequest<any>;
const body = (req: Req) => (req.validatedBody ?? {}) as Record<string, any>;
const noStore = (res: MedusaResponse) =>
  res.setHeader("Cache-Control", "private, no-store");

async function refetch(req: Req, segment: CustomerSegment, id: string) {
  return refetchScopedCustomer(
    req.scope,
    id,
    req.queryConfig.fields,
    segment.attribution,
  );
}

export function listCustomers(segment: CustomerSegment) {
  return async (req: Req, res: MedusaResponse) => {
    noStore(res);
    const split = customerRelationFields(req.queryConfig.fields);
    const { rows, metadata } = await req.scope.resolve(
      ContainerRegistrationKeys.REMOTE_QUERY,
    )(
      remoteQueryObjectFromString({
        entryPoint: "customers",
        variables: {
          filters: withSalesFilter(
            req.scope,
            { ...(req.filterableFields ?? {}), ...(segment.filter?.() ?? {}) },
            "customer",
          ),
          ...req.queryConfig.pagination,
        },
        fields: split.customer,
      }),
    );
    const customers = await withScopedCustomerRelations(
      req.scope,
      rows,
      split,
      segment.attribution,
    );
    return res.json({
      customers: segment.decorate
        ? await segment.decorate(req.scope, customers)
        : customers,
      count: metadata.count,
      offset: metadata.skip,
      limit: metadata.take,
    });
  };
}

export function retrieveCustomer(segment: CustomerSegment) {
  return async (req: Req, res: MedusaResponse) => {
    noStore(res);
    const customer = await refetch(req, segment, req.params.id);
    if (!customer)
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        segment.notFound(req.params.id),
      );
    const [result] = segment.decorate
      ? await segment.decorate(req.scope, [customer])
      : [customer];
    return res.status(200).json({ customer: result });
  };
}

export function updateCustomer(segment: CustomerSegment) {
  return async (req: Req, res: MedusaResponse) => {
    noStore(res);
    if (!(await refetchCustomer(req.params.id, req.scope, ["id"])))
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Customer with id "${req.params.id}" not found`,
      );
    const { additional_data, ...rest } = body(req);
    await updateCustomersWorkflow(req.scope).run({
      input: { selector: { id: req.params.id }, update: rest, additional_data },
    });
    return res
      .status(200)
      .json({ customer: await refetch(req, segment, req.params.id) });
  };
}

export function createCustomerAddress(segment: CustomerSegment) {
  return async (req: Req, res: MedusaResponse) => {
    noStore(res);
    const { additional_data, ...rest } = body(req);
    await createCustomerAddressesWorkflow(req.scope).run({
      input: {
        addresses: [{ ...rest, customer_id: req.params.id }],
        additional_data,
      },
    });
    return res
      .status(200)
      .json({ customer: await refetch(req, segment, req.params.id) });
  };
}

export function updateCustomerAddress(segment: CustomerSegment) {
  return async (req: Req, res: MedusaResponse) => {
    noStore(res);
    const { additional_data, ...rest } = body(req);
    await updateCustomerAddressesWorkflow(req.scope).run({
      input: {
        selector: { id: req.params.address_id, customer_id: req.params.id },
        update: rest,
        additional_data,
      },
    });
    return res
      .status(200)
      .json({ customer: await refetch(req, segment, req.params.id) });
  };
}

export function deleteCustomerAddress(segment: CustomerSegment) {
  return async (req: Req, res: MedusaResponse) => {
    noStore(res);
    const id = req.params.address_id;
    await deleteCustomerAddressesWorkflow(req.scope).run({
      input: { ids: [id] },
    });
    return res.status(200).json({
      id,
      object: "customer_address",
      deleted: true,
      parent: await refetch(req, segment, req.params.id),
    });
  };
}

export function linkCustomerGroups(segment: CustomerSegment) {
  return async (req: Req, res: MedusaResponse) => {
    noStore(res);
    const { add, remove } = body(req);
    await linkCustomerGroupsToCustomerWorkflow(req.scope).run({
      input: { id: req.params.id, add, remove },
    });
    return res
      .status(200)
      .json({ customer: await refetch(req, segment, req.params.id) });
  };
}

/** Native /admin/customers: personal orders. restrictNativeCustomerList
 * already narrows the list to B2C customers. */
export const nativeCustomerSegment: CustomerSegment = {
  attribution: { type: "personal" },
  notFound: (id) => `Customer with id: ${id} not found`,
};

/** /admin/b2b/buyers: Company orders and the Buyer's Company links. */
export const buyerSegment: CustomerSegment = {
  attribution: { type: "company" },
  filter: () => buyerCustomerFilter(true),
  decorate: async (scope, customers) => withBuyerLifecycle(scope, await withBuyerCompanies(scope, customers)),
  notFound: () => "Buyer not found",
};
