import { container } from "@medusajs/framework";
import register from "../loaders/lists";

// Medusa discovers plugin workflows after modules; plugin src/loaders is ignored.
// A missing prerequisite must fail installation before any API request is served.
register({ container });
