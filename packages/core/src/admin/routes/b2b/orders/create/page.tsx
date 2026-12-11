import { Navigate } from "react-router-dom";
/** Keep old bookmarks useful; new orders follow the native Draft lifecycle. */
const CreateB2BOrder = () => <Navigate replace to="/b2b/draft-orders/create" />;
export default CreateB2BOrder;
export const handle = { breadcrumb: () => "Create draft" };
