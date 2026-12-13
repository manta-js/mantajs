import type {AuthenticatedMedusaRequest,MedusaResponse} from "@medusajs/framework/http";
import {assertGlobalAdminContext} from "@mantajs/core/lib/authorize-admin";
import {approvalService} from "../../../../../helpers";
export async function POST(req:AuthenticatedMedusaRequest,res:MedusaResponse){assertGlobalAdminContext(req);res.json(await approvalService(req.scope).retryApprovalNotifications(req.params.id));}
