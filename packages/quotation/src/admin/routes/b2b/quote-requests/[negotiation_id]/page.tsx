import { NegotiationDetail } from "../../../../shared/public";
const Page = () => {
  return <NegotiationDetail kind="quote-requests" />;
};
export default Page;
export const handle = { breadcrumb: () => "Quote request" };
