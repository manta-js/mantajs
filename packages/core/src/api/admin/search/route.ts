import { segmentedAdminSearch } from "../../../lib/admin-search";

// Native global search: commerce entities are B2C, the rest stays native.
export const GET = segmentedAdminSearch("personal");
