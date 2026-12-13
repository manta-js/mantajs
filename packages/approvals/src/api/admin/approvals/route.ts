import type {AuthenticatedMedusaRequest,MedusaResponse} from "@medusajs/framework/http";
import {assertGlobalAdminContext} from "@mantajs/core/lib/authorize-admin";
import {approvalService} from "../../helpers";
import {directoryQuery,approvalDTO,enrichDirectory} from "../../directory";
export async function GET(req:AuthenticatedMedusaRequest,res:MedusaResponse) {
 assertGlobalAdminContext(req);const {filters,page}=directoryQuery(req.query);
 const result=await approvalService(req.scope).pageApprovals(filters,page);
 res.json({approvals:await enrichDirectory(req.scope,result.rows.map(approvalDTO)),count:result.count,limit:page.limit,offset:page.offset});
}
