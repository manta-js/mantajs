import type { ApprovalPort, Actor, Placement, Receipt, Approval } from "./types";
export const periodOf = (now:Date) => new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1)).toISOString();
export function amount(value:string):bigint {if(!/^(0|[1-9][0-9]*)(\.[0-9]{1,12})?$/.test(value))throw new Error("Invalid exact amount");const [a,b=""]=value.split(".");return BigInt(a)*10n**12n+BigInt(b.padEnd(12,"0"));}
export function decimal(value:bigint):string {const s=value<0n?-value:value;const whole=s/10n**12n;const frac=(s%10n**12n).toString().padStart(12,"0").replace(/0+$/,"");return `${value<0n?"-":""}${whole}${frac?"."+frac:""}`;}
export async function preparePlacement(_port:ApprovalPort,_input:Placement):Promise<Receipt|null> {return null;}
export async function completePlacement(_port:ApprovalPort,_receipt:Receipt,_order_id:string):Promise<void> {}
export async function compensatePlacement(_port:ApprovalPort,_receipt:Receipt):Promise<void> {}
export async function requestApproval(_port:ApprovalPort,_input:Placement):Promise<Approval> {return undefined as unknown as Approval;}
export async function decideApproval(_port:ApprovalPort,_input:{id:string;actor:Actor;status:"approved"|"rejected"}):Promise<Approval> {return undefined as unknown as Approval;}
