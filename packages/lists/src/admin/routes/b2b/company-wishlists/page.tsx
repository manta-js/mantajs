import { defineRouteConfig } from "@medusajs/admin-sdk";
import { ListBullet } from "@medusajs/icons";
import { ListCollection } from "../../lists/page";
export const config = defineRouteConfig({ label: "Company wishlists", translationNs: "manta-lists", icon: ListBullet });
export default function Collection() { return <ListCollection scope="company" />; }
