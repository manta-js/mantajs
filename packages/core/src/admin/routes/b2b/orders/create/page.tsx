import { useTranslation } from "react-i18next";
import { Navigate } from "react-router-dom";
/** Keep old bookmarks useful; new orders follow the native Draft lifecycle. */
const CreateB2BOrder = () => <Navigate replace to="/b2b/draft-orders/create" />;
export default CreateB2BOrder;
const Breadcrumb = () => { const { t } = useTranslation(); return <>{t("draftOrders.create.header")}</>; };
export const handle = { breadcrumb: () => <Breadcrumb /> };
