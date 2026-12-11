import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { createNativeCompanyBuyer, type CompanyBuyerClient, type CompanyBuyerInput } from "./company-buyer-create";
export function useCreateCompanyBuyer(client: CompanyBuyerClient) {
  // This route is /b2b/companies/:id/buyers/create; no Customer ID is a route parameter.
  const { id: companyId } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CompanyBuyerInput) => createNativeCompanyBuyer(client, companyId || "", input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["customers", "list"] }),
  });
}
