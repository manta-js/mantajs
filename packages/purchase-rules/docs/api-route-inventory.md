# HTTP route inventory

This inventory reconciles route files shipped by this package with the HTTP reference. Export counts include aliases; they do not prove middleware execution, schema coverage, archive installation or HTTP success. Authentication, bodies, errors and native guards remain in [API](api.md).

| Methods | Path | Delegation |
| --- | --- | --- |
| GET, POST | `/admin/b2b/purchase-rules` | `export { adminGetMinimum as GET, adminSetMinimum as POST, } from "../../../../lib/api";` |
| GET | `/store/b2b/companies/:company_id/carts/:cart_id/purchase-rules` | `export { storeCartMinimum as GET } from "../../../../../../../../lib/api";` |

Total: 2 route files; 3 method/path exports. Middleware added to native routes is outside these counts.
