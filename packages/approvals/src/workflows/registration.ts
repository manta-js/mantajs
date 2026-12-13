import { container } from "@medusajs/framework";
import register from "../loaders/approvals";

// Medusa 2.23 discovers plugin workflows after registering module services.
// Plugin-level src/loaders is ignored; a missing Core must fail bootstrap here.
register({ container });
