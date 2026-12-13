import {resourceReference} from "./resources";
import {createHash} from "node:crypto";
import {Modules} from "@medusajs/framework/utils";
import type {MedusaContainer,INotificationModuleService} from "@medusajs/framework/types";
import {approvalService} from "../extensions";
import type {Outbox} from "./types";
const escape=(value:unknown)=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]!));
function storefrontLink(row:Outbox) {
 try{const url=new URL(process.env.MANTA_APPROVALS_STOREFRONT_URL??"");if(!["https:","http:"].includes(url.protocol)||url.username||url.password||url.hash||url.search||!url.pathname.endsWith("/business-approvals"))throw Error();url.searchParams.set("company_id",row.company_id);url.searchParams.set("approval_id",row.approval_id);return url.href;}catch{throw new Error("configuration");}
}
/** Durable claims and native Notification idempotency; 'sent' means provider submission. */
export async function dispatchApprovalNotifications(container:MedusaContainer,resolveRecipients?:(event:Outbox)=>Promise<{to:string;channel:string}[]>) {
 const service=approvalService(container),notifications=container.resolve<INotificationModuleService>(Modules.NOTIFICATION);
 const core=container.resolve("b2b_core") as any,customers=container.resolve(Modules.CUSTOMER) as any;
 let submitted=0,deferred=0;
 for(const row of await service.claimOutbox()) {
  const token=row.claim_token!;
  try {
   const link=storefrontLink(row),record=await service.retrieveApproval(row.approval_id),approval=(record as any).data??record;
   if(approval.company_id!==row.company_id||approval.buyer_id!==row.buyer_id)throw Error("scope");
   const resource=resourceReference(approval);
   if(row.resource_reference&&(row.resource_reference.type!==resource.type||row.resource_reference.id!==resource.id))throw Error("scope");
   if(resource.type==="draft_order"&&((row.resource_revision!=null&&row.resource_revision!==approval.resource_revision)||(row.acceptance_id!=null&&row.acceptance_id!==approval.acceptance_id)))throw Error("scope");
   const company=await core.retrieveCompany(row.company_id);if(company.id!==row.company_id)throw Error("scope");
   const requester=await customers.retrieveCustomer(approval.customer_id);
   let recipients:{to:string;channel:string}[]=[];
   if(resolveRecipients)recipients=await resolveRecipients(row);
   else if(row.event!=="approval.pending") {if(requester.email)recipients=[{to:requester.email,channel:"email"}];}
   else {
    for(let skip=0;;skip+=100){const buyers=await core.listBuyers({company_id:row.company_id,active:true},{take:100,skip});
     for(const buyer of buyers){if(buyer.company_id!==row.company_id||!buyer.active||(buyer.role??"admin")!=="admin"||buyer.id===row.buyer_id||buyer.customer_id===approval.customer_id)continue;const customer=await customers.retrieveCustomer(buyer.customer_id);if(customer.email)recipients.push({to:customer.email,channel:"email"});}
     if(buyers.length<100)break;
    }
   }
   recipients=[...new Map(recipients.map(recipient=>[`${recipient.channel}:${recipient.to.trim().toLowerCase()}`,recipient])).values()];
   if(!recipients.length)throw Error("recipients");
   const action=row.event==="approval.pending"?"Approval requested":row.event==="approval.approved"?"Purchase approved":row.event==="approval.rejected"?"Purchase rejected":"Approval invalidated";
   const subject=`${action} — ${company.name??"Company"}`.replace(/[\r\n]+/g," ").slice(0,200);
   const person=[requester.first_name,requester.last_name].filter(Boolean).join(" ");
   const summary=`${resource.type==="draft_order"?"Draft order":"Cart"} ${resource.id} · ${person} · ${company.name??"Company"} · ${approval.amount} ${String(approval.currency_code).toUpperCase()}`;
   const content={subject,text:`${action}\n${summary}\n${link}`,html:`<h1>${escape(action)}</h1><p>${escape(summary)}</p><p><a href="${escape(link)}">Review purchase approval</a></p>`};
   for(const recipient of recipients) {
    if(!await service.renewOutboxLease(row.id,token))throw Error("lease");
    const suffix=createHash("sha256").update(JSON.stringify([recipient.channel,recipient.to.trim().toLowerCase()])).digest("hex");
    const idempotency_key=`${row.id}:${suffix}`;
    const [existing]=await (notifications as INotificationModuleService & {listNotifications:(filter:{idempotency_key:string},config:{take:number})=>Promise<{id:string;status:string}[]>}).listNotifications({idempotency_key},{take:1});
    // Recover an interrupted native send using the same native/provider idempotency ID.
    if(existing?.status==="pending"){
     const native=notifications as INotificationModuleService & {updateNotifications:(input:{id:string;status:"failure"})=>Promise<unknown>};
     if(typeof native.updateNotifications!=="function")throw Error("provider");
     await native.updateNotifications({id:existing.id,status:"failure"});
    }
    await notifications.createNotifications({to:recipient.to,channel:recipient.channel,template:row.event,idempotency_key,content,data:{approval_id:row.approval_id,company_id:row.company_id,resource_reference:resource},trigger_type:row.event});
   }
   if(await service.markOutboxSubmitted(row.id,token))submitted++;
  }catch(error){const reason=error instanceof Error&&["configuration","scope","recipients","lease"].includes(error.message)?error.message:"provider";await service.failOutboxSubmission(row.id,token,reason);deferred++;}
 }
 return {submitted,deferred};
}
/** Failure here leaves the committed outbox for the scheduled recovery job. */
export async function wakeApprovalNotifications(container:MedusaContainer){try{await dispatchApprovalNotifications(container);}catch{/* durable outbox remains pending */}}
