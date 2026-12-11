import { commerceDetail } from "../../../../commerce/screen";
const view = commerceDetail("customerDetail");
const Page = () => <view.Page />;
export default Page;
export const loader = view.loader;
export const handle = view.handle;
