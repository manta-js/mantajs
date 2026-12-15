import { defineRouteConfig } from "@medusajs/admin-sdk";
import { ListBullet } from "@medusajs/icons";
import { ListCollection } from "../lists/page";
export const config = defineRouteConfig({ label: "Company lists", translationNs: "manta-lists", icon: ListBullet, nested: "/b2b/companies" });
export default function Collection() { return <ListCollection scope="company" />; }
