import type {MedusaContainer} from "@medusajs/framework/types";
import {dispatchApprovalNotifications} from "../lib/notifications";
export default async function approvalNotificationsJob(container:MedusaContainer){await dispatchApprovalNotifications(container);}
export const config={name:"manta-approval-notifications",schedule:"* * * * *"};
