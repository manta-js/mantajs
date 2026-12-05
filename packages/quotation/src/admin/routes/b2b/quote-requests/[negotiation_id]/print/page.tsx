import { PrintProposal } from "../../../../../shared/public";
const Page = () => {
  return <PrintProposal kind="quote-requests" />;
};
export default Page;
export const handle = { breadcrumb: () => "Print" };
