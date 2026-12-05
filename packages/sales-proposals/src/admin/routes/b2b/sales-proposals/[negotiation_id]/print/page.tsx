import { PrintProposal } from "../../../../../shared/public";
const Page = () => {
  return <PrintProposal kind="sales-proposals" />;
};
export default Page;
export const handle = { breadcrumb: () => "Print" };
