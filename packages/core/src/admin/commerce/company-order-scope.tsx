import { createContext, useContext, type PropsWithChildren } from "react";
const CompanyOrderScope = createContext<string | undefined>(undefined);
export const useCompanyOrderScope = () => useContext(CompanyOrderScope);
export const CompanyOrdersProvider = ({ companyId, children }: PropsWithChildren<{ companyId: string }>) => {
  if (!companyId.trim()) throw Error("A Company is required for its Orders section");
  return <CompanyOrderScope.Provider value={companyId}>{children}</CompanyOrderScope.Provider>;
};
