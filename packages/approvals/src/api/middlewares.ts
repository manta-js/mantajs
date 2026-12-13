import {guardApprovalWorkflowMutation} from "./workflow-http";
import type {} from "@mantajs/core/types/rbac";
import {authenticate,defineMiddlewares} from "@medusajs/framework/http";
import {authorizeAdmin} from "@mantajs/core/lib/authorize-admin";
export default defineMiddlewares({routes:[
 {matcher:/^\/admin\/workflows-executions\/[^/]+\/(?:run|steps\/(?:success|failure))\/?$/i,method:["POST"],middlewares:[guardApprovalWorkflowMutation]},
 {matcher:"/store/b2b/companies/:company_id/draft-orders/:draft_order_id/approval",method:["GET"],middlewares:[authenticate("customer",["session","bearer"])]},
 {matcher:"/admin/approvals/:id/notifications/retry",method:["POST"],middlewares:[authenticate("user",["session","bearer","api-key"]),authorizeAdmin([{resource:"b2b_company",operation:"update"}])]},
 {matcher:"/admin/approvals",method:["GET"],middlewares:[authenticate("user",["session","bearer","api-key"]),authorizeAdmin([{resource:"b2b_company",operation:"read"}])]},
 {matcher:"/admin/approvals/:id",method:["GET"],middlewares:[authenticate("user",["session","bearer","api-key"]),authorizeAdmin([{resource:"b2b_company",operation:"read"}])]},
 {matcher:"/store/b2b/companies/:company_id/carts/:cart_id/approval",method:["GET"],middlewares:[authenticate("customer",["session","bearer"])]},
 {matcher:"/store/b2b/companies/:company_id/approval-policies",method:["GET","POST"],middlewares:[authenticate("customer",["session","bearer"])]},
 {matcher:"/store/b2b/companies/:company_id/approvals",method:["GET","POST"],middlewares:[authenticate("customer",["session","bearer"])]},
 {matcher:"/store/b2b/companies/:company_id/approvals/:id",method:["GET","POST"],middlewares:[authenticate("customer",["session","bearer"])]},
 {matcher:"/admin/b2b/companies/:company_id/approval-policies",method:["GET"],middlewares:[authenticate("user",["session","bearer","api-key"]),authorizeAdmin([{resource:"b2b_company",operation:"read"}])]},
 {matcher:"/admin/b2b/companies/:company_id/approval-policies",method:["POST"],middlewares:[authenticate("user",["session","bearer","api-key"]),authorizeAdmin([{resource:"b2b_company",operation:"update"}])]},
]});
