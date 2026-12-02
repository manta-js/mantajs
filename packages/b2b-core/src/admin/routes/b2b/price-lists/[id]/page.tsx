import { commerceDetail } from "../../../../commerce/screen";

const view = commerceDetail("priceListDetail");
const Page = () => <view.Page />;
export default Page;
export const loader = view.loader;
export const handle = view.handle;
