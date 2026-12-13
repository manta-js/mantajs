import type {} from "@mantajs/core/types/rbac";
import { authenticate, defineMiddlewares } from "@medusajs/framework/http";
import { authorizeAdmin } from "@mantajs/core/lib/authorize-admin";

const admin = authenticate("user",["session","bearer","api-key"]);
const read = authorizeAdmin([{resource:"b2b_company",operation:"read"}]);
// Guard only the plugin's routes. No native route ACL or implicit portfolio scope.
export default defineMiddlewares({routes:[
  {matcher:"/admin/b2b/sales-representative-context",method:["GET"],middlewares:[admin]},
  {matcher:"/admin/b2b/sales-representatives",method:["GET"],middlewares:[admin,read]},
  {matcher:"/admin/b2b/companies/:company_id/sales-representative",method:["GET"],middlewares:[admin,read]},
  {matcher:"/admin/b2b/companies/:company_id/sales-representative",method:["POST"],middlewares:[admin,authorizeAdmin([{resource:"b2b_company",operation:"update"}])]},
]});
