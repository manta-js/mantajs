import { coreLabel } from "../../../i18n/core-labels";
import { commerceScreen } from "../../../commerce/screen";

const view = commerceScreen("reservationList");
const Page = () => <view.Page />;
export default Page;
export const handle = { ...view.handle, breadcrumb: () => coreLabel("Reservations") };
