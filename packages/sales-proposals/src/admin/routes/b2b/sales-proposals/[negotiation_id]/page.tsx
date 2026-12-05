import { NegotiationDetail } from "../../../../shared/public";
const Page = () => {
  return <NegotiationDetail kind="sales-proposals" />;
};
export default Page;
export const handle = { breadcrumb: () => "Sales proposal" };
