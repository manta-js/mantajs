import type { MedusaResponse } from "@medusajs/framework/http";
import { GET as nativeGET } from "@medusajs/medusa/api/admin/promotions/rule-attribute-options/[rule_type]/route";
export async function GET(req: Parameters<typeof nativeGET>[0], res: MedusaResponse) {
  return nativeGET(req, { json: (body: any) => res.json({ ...body,
    attributes: body.attributes.filter((attribute: any) => attribute.value !== "customer.groups.id"),
  }) } as MedusaResponse);
}
