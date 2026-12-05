import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils";
import { readLinks, readStore } from "../lib/stores";
export type AttachStoreInput = {
  company_id: string;
  stock_location_id: string;
};
const consignmentAttachStoreStep = createStep(
  "consignment-attach-store",
  async (input: AttachStoreInput, { container }) => {
    const result = await container.resolve(Modules.LOCKING).execute(
      `consignment:location:${input.stock_location_id}`,
      async () => {
        const query = container.resolve(ContainerRegistrationKeys.QUERY);
        const { data: companies } = await query.graph({
          entity: "b2b_company",
          fields: ["id"],
          filters: { id: input.company_id },
        });
        if (!companies.length)
          throw new MedusaError(
            MedusaError.Types.NOT_FOUND,
            "Company not found",
          );
        const { data: locations } = await query.graph({
          entity: "stock_location",
          fields: ["id", "sales_channels.id"],
          filters: { id: input.stock_location_id },
        });
        if (!locations.length)
          throw new MedusaError(
            MedusaError.Types.NOT_FOUND,
            "Stock location not found",
          );
        // All sales-channel stock is treated as web stock in this increment.
        if (locations[0].sales_channels?.length)
          throw new MedusaError(
            MedusaError.Types.NOT_ALLOWED,
            "This location supplies a sales channel. Choose a store location without web stock.",
          );
        const [existing] = await readLinks(container, {
          stock_location_id: input.stock_location_id,
        });
        if (existing && existing.b2b_company_id !== input.company_id)
          throw new MedusaError(
            MedusaError.Types.NOT_ALLOWED,
            "This store already belongs to another company.",
          );
        // Native link.create upserts the same composite primary key, including extra columns.
        if (!existing?.is_consignment) {
          try {
            await container.resolve(ContainerRegistrationKeys.LINK).create({
              b2b_core: { b2b_company_id: input.company_id },
              [Modules.STOCK_LOCATION]: {
                stock_location_id: input.stock_location_id,
              },
              data: { is_consignment: true },
            });
          } catch (error) {
            // A separate worker may have won the database uniqueness race.
            const [winner] = await readLinks(container, {
              stock_location_id: input.stock_location_id,
            });
            if (!winner) throw error;
            if (winner.b2b_company_id !== input.company_id)
              throw new MedusaError(
                MedusaError.Types.NOT_ALLOWED,
                "This store already belongs to another company.",
              );
            if (!winner.is_consignment) throw error;
          }
        }
        return await readStore(container, input.stock_location_id);
      },
      { timeout: 30 },
    );
    // A single idempotent effect: retry after a read failure reuses the persisted link.
    return new StepResponse(result);
  },
);
const consignmentAttachStoreWorkflow = createWorkflow(
  "consignment-attach-store",
  function (input: AttachStoreInput) {
    return new WorkflowResponse(consignmentAttachStoreStep(input));
  },
);

export { consignmentAttachStoreWorkflow as attachStoreWorkflow };
