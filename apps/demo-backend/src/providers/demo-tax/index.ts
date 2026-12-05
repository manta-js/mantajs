import { ModuleProvider, Modules } from "@medusajs/framework/utils";
import DemoTaxProvider from "./service";
export default ModuleProvider(Modules.TAX, { services: [DemoTaxProvider] });
