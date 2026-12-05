import { ModuleProvider, Modules } from "@medusajs/framework/utils";
import { DemoCardProvider, DemoBankProvider } from "./service";
export default ModuleProvider(Modules.PAYMENT, {
  services: [DemoCardProvider, DemoBankProvider],
});
