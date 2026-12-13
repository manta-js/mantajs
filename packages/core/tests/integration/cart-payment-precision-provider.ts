import { randomUUID } from "node:crypto";
import { AbstractPaymentProvider,BigNumber,ModuleProvider,Modules,PaymentActions,PaymentSessionStatus } from "@medusajs/framework/utils";

/** Native provider probe on owned Factory data, not a PSP transport simulation. */
class PrecisionProvider extends AbstractPaymentProvider {
  static identifier="precision";
  constructor(container:Record<string,unknown>,options:Record<string,unknown>){super(container,options);}
  private observed(amount:Parameters<AbstractPaymentProvider["initiatePayment"]>[0]["amount"]){
    if(typeof amount==="number")throw new Error("Provider received a numeric projection instead of canonical server money");
    return new BigNumber(amount).toString();
  }
  async initiatePayment(input:Parameters<AbstractPaymentProvider["initiatePayment"]>[0]){return{id:randomUUID(),data:{observed_amount:this.observed(input.amount)},status:PaymentSessionStatus.PENDING};}
  async updatePayment(input:Parameters<AbstractPaymentProvider["updatePayment"]>[0]){return{data:{...input.data,observed_amount:this.observed(input.amount)}};}
  async authorizePayment(){return{data:{},status:PaymentSessionStatus.AUTHORIZED};}
  async capturePayment(){return{data:{}};}
  async refundPayment(){return{data:{}};}
  async cancelPayment(){return{data:{}};}
  async deletePayment(){return{data:{}};}
  async retrievePayment(){return{data:{}};}
  async getPaymentStatus(){return{status:PaymentSessionStatus.PENDING};}
  async getWebhookActionAndData(){return{action:PaymentActions.NOT_SUPPORTED};}
}
export default ModuleProvider(Modules.PAYMENT,{services:[PrecisionProvider]});
