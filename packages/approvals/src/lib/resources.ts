import type {ResourceIdentity,ResourceReference,ApprovalPort} from "./types";
export function resourceReference(value:ResourceIdentity):ResourceReference {
 const reference=value.resource_reference??(value.cart_id?{type:"cart" as const,id:value.cart_id}:undefined);
 if(!reference||!["cart","draft_order"].includes(reference.type)||typeof reference.id!=="string"||!reference.id)throw new Error("Explicit purchase resource required");
 if(reference.type==="cart") {if(value.cart_id!==reference.id||value.resource_revision!==undefined||value.proposition_id!==undefined||value.acceptance_id!==undefined)throw new Error("Cart resource identity mismatch");}
 else if(value.cart_id!==null||!Number.isSafeInteger(value.resource_revision)||Number(value.resource_revision)<1||!value.proposition_id||!value.acceptance_id)throw new Error("Qualified Draft revision and acceptance required");
 return reference;
}
export function resourceFields(value:ResourceIdentity):ResourceIdentity {
 const reference=resourceReference(value);
 return reference.type==="cart"?{cart_id:reference.id,resource_reference:reference}:{cart_id:null,resource_reference:reference,resource_revision:value.resource_revision,proposition_id:value.proposition_id,acceptance_id:value.acceptance_id};
}
export function sameResource(left:ResourceIdentity,right:ResourceIdentity) {
 const a=resourceReference(left),b=resourceReference(right);
 return a.type===b.type&&a.id===b.id&&left.resource_revision===right.resource_revision&&left.proposition_id===right.proposition_id&&left.acceptance_id===right.acceptance_id;
}
export function resourceReservation(port:ApprovalPort,value:ResourceIdentity){const reference=resourceReference(value);if(port.resourceReservation)return port.resourceReservation(reference);if(reference.type==="cart")return port.cartReservation(reference.id);throw new Error("Draft resource persistence unavailable");}
export function resourceApproval(port:ApprovalPort,value:ResourceIdentity){const reference=resourceReference(value);if(port.resourceApproval)return port.resourceApproval(reference);if(reference.type==="cart")return port.cartApproval(reference.id);throw new Error("Draft resource persistence unavailable");}
