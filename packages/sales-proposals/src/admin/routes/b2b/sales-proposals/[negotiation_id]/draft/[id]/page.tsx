import { useTranslation } from "react-i18next";
import { negotiationScreen } from "../../../../../../shared/public";
export default negotiationScreen("draftDetail", "sales-proposals");
const Breadcrumb = () => { const { t } = useTranslation(); return <>{t("b2b.negotiations.draft", "Draft")}</>; };
export const handle = { permissions: ["order:read"], requireAll: true, breadcrumb: () => <Breadcrumb /> };
