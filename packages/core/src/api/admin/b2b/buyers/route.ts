import { buyerSegment, listCustomers } from "../../../../lib/scoped-customer-routes";
/** Native identity list; Company access and invitations belong to each Company. */
export const GET = listCustomers(buyerSegment);
