import type { StockCount } from "./counts";
import type { UnsoldReturn } from "./returns";
import type { Request } from "./requests";
import type { SalesReport } from "./sales";
export type RequestOperation = Request & { type: "request" };
export type Operation =
  | RequestOperation
  | SalesReport
  | UnsoldReturn
  | StockCount;
