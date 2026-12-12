import { createHash } from "node:crypto";
import { Modules } from "@medusajs/framework/utils";
import type { MedusaContainer, INotificationModuleService } from "@medusajs/framework/types";
import { approvalService } from "../extensions";
import type { Outbox } from "./types";
/** Manual/worker entry point, no timer or SMTP configured by this package.
 * 'sent' means submitted to native Notification, not delivered to a human. */
export async function dispatchApprovalNotifications(container:MedusaContainer,resolveRecipients:(event:Outbox)=>Promise<{to:string;channel:string}[]>) {
 const service=approvalService(container),notifications=container.resolve<INotificationModuleService>(Modules.NOTIFICATION);
 let submitted=0;
 for(const row of await service.pendingOutbox()) {
  const recipients=await resolveRecipients(row);
  if(!recipients.length)continue;
  for(const recipient of recipients) {
   const suffix=createHash("sha256").update(JSON.stringify([recipient.channel,recipient.to])).digest("hex");
   await notifications.createNotifications({to:recipient.to,channel:recipient.channel,template:row.event,idempotency_key:`${row.id}:${suffix}`,data:{approval_id:row.approval_id,company_id:row.company_id,buyer_id:row.buyer_id},trigger_type:row.event});
  }
  await service.markOutboxSubmitted(row.id);submitted++;
 }
 return {submitted};
}
