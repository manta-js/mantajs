import { GET as native } from "@medusajs/medusa/api/store/products/route";
import { personalCatalog } from "../../../lib/personal-catalog";
export const GET = personalCatalog(native);
