import { getI18n } from "react-i18next";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { useLoaderData, useRevalidator, type LoaderFunctionArgs, type UIMatch } from "react-router-dom";
import { CartDetail } from "../../../../components/cart-detail";
import { api, type Row } from "../../../../lib/api";
type CartData = { cart: Row };
export const loader = ({ params }: LoaderFunctionArgs) => api<CartData>(`/admin/b2b/carts/${encodeURIComponent(params.id || "")}`);
const Page = () => {
  const data = useLoaderData() as CartData;
  const revalidator = useRevalidator();
  return <PermissionGuard permission="b2b_company:read"><CartDetail cart={data.cart} onRefresh={() => revalidator.revalidate()} refreshing={revalidator.state === "loading"} /></PermissionGuard>;
};
export default Page;
export const handle = { breadcrumb: ({ loaderData }: UIMatch<CartData>) => loaderData?.cart?.company?.name || getI18n()?.t("b2b.cartDetail.unavailableCompany", { defaultValue: "Company unavailable" }) || "Company unavailable" };
