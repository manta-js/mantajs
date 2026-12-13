import {wakeApprovalNotifications} from "../lib/notifications";
// Adapted orchestration from Medusa B2B starter create-approvals/update-approval (MIT).
import {createStep,createWorkflow,StepResponse,WorkflowResponse} from "@medusajs/framework/workflows-sdk";
import {approvalService} from "../extensions";
import type {Placement,Actor} from "../lib/types";
const createApprovalStep=createStep("manta-create-approval",async(input:Placement,{container})=>{const result=await approvalService(container).requestApproval(input);await wakeApprovalNotifications(container);return new StepResponse(result);});
export const createApprovalsWorkflow=createWorkflow("manta-create-approvals",(input:Placement)=>new WorkflowResponse(createApprovalStep(input)));
const updateApprovalStep=createStep("manta-update-approval",async(input:{id:string;actor:Actor;status:"approved"|"rejected"},{container})=>{const result=await approvalService(container).decideApproval(input);await wakeApprovalNotifications(container);return new StepResponse(result);});
export const updateApprovalsWorkflow=createWorkflow("manta-update-approvals",(input:{id:string;actor:Actor;status:"approved"|"rejected"})=>new WorkflowResponse(updateApprovalStep(input)));
