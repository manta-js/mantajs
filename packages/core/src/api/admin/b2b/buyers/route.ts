import { buyerSegment, listCustomers } from "../../../../lib/scoped-customer-routes";

/** Native customer list restricted in SQL to customers linked to a Company.
 * Expanded orders are Company orders. */
export const GET = listCustomers(buyerSegment);
