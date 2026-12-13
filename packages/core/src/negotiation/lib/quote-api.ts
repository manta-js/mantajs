import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import * as api from "./api";
function canonical(
  handler: (req: MedusaRequest, res: MedusaResponse) => Promise<any>,
) {
  return (req: MedusaRequest, res: MedusaResponse) => {
    const original = res.json.bind(res);
    res.json = ((value: any) =>
      original({
        ...value,
        ...(value.proposition ? { quote: value.proposition } : {}),
        ...(value.propositions ? { quotes: value.propositions } : {}),
      })) as typeof res.json;
    return handler(req, res);
  };
}
export const adminCollection = canonical(api.adminCollection);
export const adminDetail = canonical(api.adminDetail);
export const storeCollection = canonical(api.storeCollection);
export const storeDetail = canonical(api.storeDetail);
export const publish = canonical(api.publish);
export const cancel = canonical(api.cancel);
export const withdraw = canonical(api.withdraw);
export const requestChange = canonical(api.requestChange);
export const accept = canonical(api.accept);
export const confirm = canonical(api.confirm);
export const messages = canonical(api.quoteMessage);
export const reject = canonical(api.reject);
export const followup = canonical(api.followup);
export const followupJournal = canonical(api.followupJournal);
export const notes = canonical(api.notes);
