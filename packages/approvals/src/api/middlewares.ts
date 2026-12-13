import {authenticate,defineMiddlewares} from "@medusajs/framework/http";
import {authorizeAdmin} from "@mantajs/core/lib/authorize-admin";
export default defineMiddlewares({routes:[
 {matcher:"/store/b2b/companies/:company_id/carts/:cart_id/approval",method:["GET"],middlewares:[authenticate("customer",["session","bearer"])]},
 {matcher:"/store/b2b/companies/:company_id/approval-policies",method:["GET","POST"],middlewares:[authenticate("customer",["session","bearer"])]},
 {matcher:"/store/b2b/companies/:company_id/approvals",method:["GET","POST"],middlewares:[authenticate("customer",["session","bearer"])]},
 {matcher:"/store/b2b/companies/:company_id/approvals/:id",method:["POST"],middlewares:[authenticate("customer",["session","bearer"])]},
 {matcher:"/admin/b2b/companies/:company_id/approval-policies",method:["GET"],middlewares:[authenticate("user",["session","bearer","api-key"]),authorizeAdmin([{resource:"store",operation:"read"}])]},
 {matcher:"/admin/b2b/companies/:company_id/approval-policies",method:["POST"],middlewares:[authenticate("user",["session","bearer","api-key"]),authorizeAdmin([{resource:"store",operation:"update"}])]},
]});
