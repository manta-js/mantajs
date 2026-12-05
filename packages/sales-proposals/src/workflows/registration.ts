import { container } from "@medusajs/framework";
import register from "../loaders/register";

// Medusa 2.23 imports plugin workflows after module services are registered.
// Plugin-level src/loaders are not discovered. Keep installation synchronous:
// a missing or incompatible prerequisite must reject bootstrap itself.
register({ container });
