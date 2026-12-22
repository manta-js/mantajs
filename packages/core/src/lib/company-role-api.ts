import { storeCompanyId } from "../extensions/store-company";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { body, adminAudit } from "./admin";
import { core, requireCompany } from "./context";
import { assertGlobalAdminContext } from "./authorize-admin";
import { assertSalesCompany } from "../sales-scope";
export async function merchantBuyerRole(req: MedusaRequest, res: MedusaResponse) {
 assertGlobalAdminContext(req);
 await assertSalesCompany(req.scope, req.params.company_id);
 const {role}=body(z.object({role:z.enum(["admin","member"])}).strict(),req);
 const buyer=await core(req.scope).setCompanyBuyerRole(req.params.company_id,req.params.customer_id,role,adminAudit(req));
 res.setHeader("Cache-Control","private, no-store");return res.json({buyer});
}
export async function companyBuyerRole(req: MedusaRequest, res: MedusaResponse) {
 const actor=(req as any).auth_context;
 if(actor?.actor_type!=="customer" || !actor.actor_id) throw new MedusaError(MedusaError.Types.UNAUTHORIZED,"Customer authentication required");
 await requireCompany(req.scope,storeCompanyId(req),actor.actor_id,"members.manage");
 const {role}=body(z.object({role:z.enum(["admin","member"])}).strict(),req);
 const buyer=await core(req.scope).setCompanyBuyerRole(storeCompanyId(req),req.params.customer_id,role,{actor:{type:"customer",id:actor.actor_id},origin:"store"});
 res.setHeader("Cache-Control","private, no-store");return res.json({buyer});
}
